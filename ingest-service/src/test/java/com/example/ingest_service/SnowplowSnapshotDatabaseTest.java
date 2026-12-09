package com.example.ingest_service;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.common.WinterWatchReport;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

@EnabledIfEnvironmentVariable(named = "CTT_COUNTER_DISPOSABLE_DB_URL", matches = ".+")
class SnowplowSnapshotDatabaseTest {
    @Test
    void retainsThePreviousSnapshotOnFailureAndConcurrentOlderUpdates() throws Exception {
        String url = System.getenv("CTT_COUNTER_DISPOSABLE_DB_URL");
        String schema = "snowplow_" + UUID.randomUUID().toString().replace("-", "");
        var admin = new JdbcTemplate(new DriverManagerDataSource(url, "postgres", ""));
        admin.execute("create schema " + schema);
        try {
            String scopedUrl = url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema;
            var jdbc = new JdbcTemplate(new DriverManagerDataSource(scopedUrl, "postgres", ""));
            jdbc.execute(Files.readString(Path.of("src/main/resources/db/migration/V30__current_winter_watch_snapshot.sql")));
            var writer = new SnowplowSnapshotWriter(jdbc, new ObjectMapper().findAndRegisterModules());
            Instant time = Instant.parse("2026-12-08T19:00:00Z");
            var report = new WinterWatchReport("example", "I70", "UNKNOWN", -105.72, 39.72, 0.0, null, time);
            writer.publish(time, time.plusSeconds(1), time, List.of(report));
            writer.recordFailure(time.plusSeconds(60), "HTTP_500");
            writer.publish(time.plusSeconds(30), time.plusSeconds(61), null, List.of());
            assertThat(jdbc.queryForObject("select reports->0->>'id' from winter_watch_snapshot", String.class)).isEqualTo("example");
            assertThat(jdbc.queryForObject("select failure from winter_watch_snapshot", String.class)).isEqualTo("HTTP_500");
            writer.publish(time.plusSeconds(120), time.plusSeconds(121), null, List.of());
            assertThat(jdbc.queryForObject("select reports::text from winter_watch_snapshot", String.class)).isEqualTo("[]");
            assertThat(jdbc.queryForObject("select failure from winter_watch_snapshot", String.class)).isNull();
        } finally {
            admin.execute("drop schema " + schema + " cascade");
        }
    }
}
