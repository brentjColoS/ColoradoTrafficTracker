package com.example.ingest_service;

import com.example.common.WinterWatchReport;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectWriter;
import com.fasterxml.jackson.databind.SerializationFeature;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@Component
@ConditionalOnProperty(name = "traffic.cdot-snowplows.enabled", havingValue = "true")
final class SnowplowSnapshotWriter {
    private static final Logger log = LoggerFactory.getLogger(SnowplowSnapshotWriter.class);
    private static final Duration RETENTION = Duration.ofDays(30);
    private final JdbcTemplate jdbc;
    private final ObjectWriter json;
    private final TransactionTemplate transaction;
    private final boolean historyEnabled;

    SnowplowSnapshotWriter(JdbcTemplate jdbc, ObjectMapper mapper, PlatformTransactionManager manager,
        @Value("${traffic.cdot-snowplows.history-enabled:false}") boolean historyEnabled) {
        this.jdbc = jdbc;
        this.json = mapper.writer().without(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
        this.historyEnabled = historyEnabled;
        this.transaction = new TransactionTemplate(manager);
        this.transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.transaction.setTimeout(3);
    }

    void publish(Instant attemptedAt, Instant completedAt, Instant latestSource, List<WinterWatchReport> reports) {
        final String payload;
        try {
            payload = json.writeValueAsString(reports);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("Cannot serialize the normalized snowplow snapshot");
        }
        Timestamp completed = Timestamp.from(completedAt);
        Timestamp source = latestSource == null ? null : Timestamp.from(latestSource);
        int accepted = transaction.execute(status -> jdbc.update("""
            insert into winter_watch_snapshot (singleton, attempted_at, completed_at, latest_source_at, reports)
            values (true, ?, ?, ?, cast(? as jsonb))
            on conflict (singleton) do update set attempted_at = excluded.attempted_at,
                completed_at = excluded.completed_at, latest_source_at = excluded.latest_source_at,
                reports = excluded.reports, failure = null
            where winter_watch_snapshot.attempted_at < excluded.attempted_at
            """, Timestamp.from(attemptedAt), completed, source, payload));
        if (historyEnabled && accepted == 1) appendHistory(completed, source, payload);
    }

    private void appendHistory(Timestamp completed, Timestamp source, String payload) {
        // The live snapshot must be committed before optional history can block or fail.
        try {
            transaction.executeWithoutResult(status -> {
                jdbc.execute("set local lock_timeout = '1s'");
                jdbc.execute("set local statement_timeout = '2s'");
                jdbc.update("""
                    insert into winter_watch_history (completed_at, latest_source_at, reports)
                    values (?, ?, cast(? as jsonb))
                    """, completed, source, payload);
                jdbc.update("delete from winter_watch_history where completed_at < ?",
                    Timestamp.from(completed.toInstant().minus(RETENTION)));
            });
        } catch (RuntimeException error) {
            log.warn("Snowplow history was not retained ({}). Live snapshot committed; check V31, locks and permissions "
                + "or disable CDOT_SNOWPLOWS_HISTORY_ENABLED. No provider retry is needed.", error.getClass().getSimpleName());
        }
    }

    void recordFailure(Instant attemptedAt, String reason) {
        jdbc.update("""
            insert into winter_watch_snapshot (singleton, attempted_at, failure) values (true, ?, ?)
            on conflict (singleton) do update set attempted_at = excluded.attempted_at, failure = excluded.failure
            where winter_watch_snapshot.attempted_at < excluded.attempted_at
            """, Timestamp.from(attemptedAt), reason);
    }
}
