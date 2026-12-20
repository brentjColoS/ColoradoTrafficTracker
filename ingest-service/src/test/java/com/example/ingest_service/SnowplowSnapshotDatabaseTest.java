package com.example.ingest_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import com.example.common.WinterWatchReport;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;

@EnabledIfEnvironmentVariable(named = "CTT_COUNTER_DISPOSABLE_DB_URL", matches = ".+")
class SnowplowSnapshotDatabaseTest {
    private static final Instant TIME = Instant.parse("2026-12-08T19:00:00Z");
    private static final WinterWatchReport PLOW = new WinterWatchReport("example", "I70", "UNKNOWN",
        -105.72, 39.72, 0.0, null, TIME);
    private final String schema = "snowplow_" + UUID.randomUUID().toString().replace("-", "");
    private JdbcTemplate admin;
    private JdbcTemplate jdbc;

    @BeforeEach
    void createSchema() throws Exception {
        String url = System.getenv("CTT_COUNTER_DISPOSABLE_DB_URL");
        admin = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", ""));
        admin.execute("create schema " + schema);
        String scopedUrl = url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema;
        jdbc = new JdbcTemplate(new DriverManagerDataSource(scopedUrl, "postgres", ""));
        Path migrations = Path.of("src/main/resources/db/migration");
        admin.execute("alter default privileges in schema " + schema + " grant select on tables to public");
        jdbc.execute(Files.readString(migrations.resolve("V30__current_winter_watch_snapshot.sql")));
        jdbc.execute(Files.readString(migrations.resolve("V31__winter_watch_history.sql")));
    }

    @AfterEach
    void dropSchema() {
        admin.execute("drop schema if exists " + schema + " cascade");
    }

    @Test
    void liveReadGrantsDoNotExtendToThePrivateArchive() {
        assertThat(jdbc.queryForList("""
            select table_name from information_schema.table_privileges
            where table_schema = current_schema() and grantee = 'PUBLIC' and privilege_type = 'SELECT'
            """, String.class)).containsExactly("winter_watch_snapshot");
    }

    @Test
    void disabledHistoryStillPublishesCurrentReports() {
        writer(false).publish(TIME, TIME.plusSeconds(1), TIME, List.of(PLOW));
        assertThat(jdbc.queryForObject("select reports->0->>'id' from winter_watch_snapshot", String.class)).isEqualTo("example");
        assertThat(completions()).isEmpty();
    }

    @Test
    void archivesOnlyAcceptedSnapshotsIncludingEmptyResultsAndUnchangedReports() {
        var writer = writer(true);
        writer.publish(TIME, TIME.plusSeconds(1), TIME, List.of(PLOW));
        writer.recordFailure(TIME.plusSeconds(60), "HTTP_500");
        writer.publish(TIME.plusSeconds(30), TIME.plusSeconds(61), null, List.of());
        assertThat(jdbc.queryForObject("select reports->0->>'id' from winter_watch_snapshot", String.class)).isEqualTo("example");
        assertThat(jdbc.queryForObject("select failure from winter_watch_snapshot", String.class)).isEqualTo("HTTP_500");
        writer.publish(TIME.plusSeconds(120), TIME.plusSeconds(121), TIME, List.of(PLOW));
        writer.publish(TIME.plusSeconds(180), TIME.plusSeconds(181), null, List.of());
        assertThat(jdbc.queryForObject("select reports::text from winter_watch_snapshot", String.class)).isEqualTo("[]");
        assertThat(jdbc.queryForObject("select failure from winter_watch_snapshot", String.class)).isNull();
        assertThat(completions()).containsExactly(TIME.plusSeconds(1), TIME.plusSeconds(121), TIME.plusSeconds(181));
        assertThat(jdbc.queryForObject("""
            select count(*) from winter_watch_history
            where reports->0->>'id' = 'example' and reports->0->>'observedAt' = ? and latest_source_at = ?
            """, Integer.class, TIME.toString(), Timestamp.from(TIME))).isEqualTo(2);
        assertThat(jdbc.queryForObject("""
            select count(*) from winter_watch_history where reports = '[]'::jsonb and latest_source_at is null
            """, Integer.class)).isOne();
    }

    @Test
    void prunesOnlyHistoryStrictlyOlderThanThirtyDaysFromCompletion() {
        var writer = writer(true);
        Instant end = TIME.plus(Duration.ofDays(30));
        writer.publish(TIME, TIME.plusSeconds(1), TIME, List.of(PLOW));
        writer.publish(TIME.plusSeconds(60), TIME.plusSeconds(61), TIME, List.of(PLOW));
        writer.publish(end, end.plusSeconds(61), null, List.of());
        assertThat(completions()).containsExactly(TIME.plusSeconds(61), end.plusSeconds(61));
    }

    @Test
    void conflictingHistoryCannotOverwriteTheOriginalOrRollBackTheLiveJpaTransaction() {
        var factory = new LocalContainerEntityManagerFactoryBean();
        factory.setDataSource(jdbc.getDataSource());
        factory.setPackagesToScan("com.example.ingest_service");
        factory.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
        factory.setJpaPropertyMap(java.util.Map.of("hibernate.hbm2ddl.auto", "none"));
        factory.afterPropertiesSet();
        try {
            var writer = new SnowplowSnapshotWriter(jdbc, new ObjectMapper().findAndRegisterModules(),
                new JpaTransactionManager(factory.getObject()), true);
            Instant completed = TIME.plusSeconds(60);
            writer.publish(TIME, completed, TIME, List.of(PLOW));
            writer.publish(TIME.plusSeconds(30), completed, null, List.of());
            assertThat(jdbc.queryForObject("select reports::text from winter_watch_snapshot", String.class))
                .isEqualTo("[]");
            assertThat(jdbc.queryForObject("select reports->0->>'id' from winter_watch_history", String.class))
                .isEqualTo("example");
        } finally {
            factory.destroy();
        }
    }

    @Test
    void lockedHistoryLeavesAGapWithoutLosingTheCurrentSnapshot() throws Exception {
        var writer = writer(true);
        try (var connection = jdbc.getDataSource().getConnection()) {
            connection.setAutoCommit(false);
            try (var statement = connection.createStatement()) {
                statement.execute("lock table winter_watch_history in access exclusive mode");
                assertTimeoutPreemptively(Duration.ofSeconds(5),
                    () -> writer.publish(TIME, TIME.plusSeconds(1), TIME, List.of(PLOW)));
                assertThat(jdbc.queryForObject("select reports->0->>'id' from winter_watch_snapshot", String.class))
                    .isEqualTo("example");
            } finally {
                connection.rollback();
            }
        }
        assertThat(completions()).isEmpty();
        writer.publish(TIME.plusSeconds(120), TIME.plusSeconds(121), TIME, List.of(PLOW));
        assertThat(completions()).containsExactly(TIME.plusSeconds(121));
    }

    private SnowplowSnapshotWriter writer(boolean historyEnabled) {
        return new SnowplowSnapshotWriter(jdbc, new ObjectMapper().findAndRegisterModules(),
            new DataSourceTransactionManager(jdbc.getDataSource()), historyEnabled);
    }

    private List<Instant> completions() {
        return jdbc.query("select completed_at from winter_watch_history order by completed_at",
            (row, index) -> row.getTimestamp(1).toInstant());
    }
}
