package com.example.ingest_service;

import com.example.common.WinterWatchReport;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "traffic.cdot-snowplows.enabled", havingValue = "true")
final class SnowplowSnapshotWriter {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    SnowplowSnapshotWriter(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    void publish(Instant attemptedAt, Instant completedAt, Instant latestSource, List<WinterWatchReport> reports) {
        final String payload;
        try {
            payload = json.writeValueAsString(reports);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("Cannot serialize the normalized snowplow snapshot");
        }
        jdbc.update("""
            insert into winter_watch_snapshot (singleton, attempted_at, completed_at, latest_source_at, reports)
            values (true, ?, ?, ?, cast(? as jsonb))
            on conflict (singleton) do update set attempted_at = excluded.attempted_at,
                completed_at = excluded.completed_at, latest_source_at = excluded.latest_source_at,
                reports = excluded.reports, failure = null
            where winter_watch_snapshot.attempted_at < excluded.attempted_at
            """, Timestamp.from(attemptedAt), Timestamp.from(completedAt),
            latestSource == null ? null : Timestamp.from(latestSource), payload);
    }

    void recordFailure(Instant attemptedAt, String reason) {
        jdbc.update("""
            insert into winter_watch_snapshot (singleton, attempted_at, failure) values (true, ?, ?)
            on conflict (singleton) do update set attempted_at = excluded.attempted_at, failure = excluded.failure
            where winter_watch_snapshot.attempted_at < excluded.attempted_at
            """, Timestamp.from(attemptedAt), reason);
    }
}
