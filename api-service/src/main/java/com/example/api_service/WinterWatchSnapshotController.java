package com.example.api_service;

import com.example.common.WinterWatchReport;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnProperty(name = "dashboard.winter-watch-live.enabled", havingValue = "true")
final class WinterWatchSnapshotController {
    private static final Logger log = LoggerFactory.getLogger(WinterWatchSnapshotController.class);
    private static final TypeReference<List<WinterWatchReport>> REPORTS = new TypeReference<>() {};
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final Duration maxAge;
    private final WinterWatchMotion motion = new WinterWatchMotion();
    private final ScheduledExecutorService warmer = Executors.newSingleThreadScheduledExecutor(
        Thread.ofPlatform().daemon().name("winter-watch-snapshot").factory());

    WinterWatchSnapshotController(JdbcTemplate jdbc, ObjectMapper json,
        @Value("${dashboard.winter-watch-live.max-age-seconds:0}") int maxAgeSeconds) {
        if (maxAgeSeconds <= 0) throw new IllegalArgumentException("Configure a Winter Watch observation age limit");
        this.jdbc = jdbc;
        this.json = json;
        this.maxAge = Duration.ofSeconds(maxAgeSeconds);
    }

    @PostConstruct
    void start() {
        warmer.scheduleWithFixedDelay(this::warm, 0, 1, TimeUnit.MINUTES);
    }

    @PreDestroy
    void stop() {
        warmer.shutdownNow();
    }

    void warm() {
        try {
            readSnapshot();
        } catch (RuntimeException failure) {
            motion.clear();
            log.warn("Winter Watch snapshot warm-up failed ({}); retrying in one minute", failure.getClass().getSimpleName());
        }
    }

    @GetMapping("/dashboard-api/winter-watch/current")
    ResponseEntity<Snapshot> current() {
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofSeconds(10)).cachePrivate())
            .body(readSnapshot());
    }

    private Snapshot readSnapshot() {
        Instant now = Instant.now();
        List<Snapshot> snapshots = jdbc.query("""
            select completed_at, latest_source_at, reports::text, failure from winter_watch_snapshot where singleton
            """, (row, index) -> {
            var completedAt = row.getTimestamp("completed_at");
            var latestSource = row.getTimestamp("latest_source_at");
            try {
                return classify(completedAt == null ? null : completedAt.toInstant(),
                    latestSource == null ? null : latestSource.toInstant(), row.getString("failure"),
                    json.readValue(row.getString("reports"), REPORTS), now, maxAge);
            } catch (JsonProcessingException error) {
                throw new IllegalStateException("Invalid normalized Winter Watch snapshot");
            }
        });
        Snapshot snapshot = snapshots.isEmpty() ? classify(null, null, null, List.of(), now, maxAge) : snapshots.getFirst();
        return motion.attach(snapshot, now, maxAge);
    }

    static Snapshot classify(Instant completedAt, Instant latestSource, String failure, List<WinterWatchReport> reports,
        Instant now, Duration maxAge) {
        if (completedAt == null) return new Snapshot("UNAVAILABLE", null, failure, Set.of(), List.of());
        Instant cutoff = now.minus(maxAge);
        if (completedAt.isBefore(cutoff)) return new Snapshot("STALE", completedAt, failure, Set.of(), List.of());
        List<WinterWatchReport> current = reports.stream().filter(report -> !report.observedAt().isBefore(cutoff)).toList();
        Set<String> currentRoutes = current.stream().map(WinterWatchReport::route).collect(Collectors.toSet());
        Set<String> staleCorridors = reports.stream().map(WinterWatchReport::route)
            .filter(route -> !currentRoutes.contains(route)).collect(Collectors.toUnmodifiableSet());
        boolean stale = failure != null || (current.isEmpty()
            && (!reports.isEmpty() || (latestSource != null && latestSource.isBefore(cutoff))));
        return new Snapshot(stale ? "STALE" : "FRESH", completedAt, failure, staleCorridors, current);
    }

    record Snapshot(String status, Instant completedAt, String failure, Set<String> staleCorridors,
                    List<WinterWatchReport> reports, @JsonInclude(JsonInclude.Include.NON_NULL) Snapshot motionStart) {
        Snapshot(String status, Instant completedAt, String failure, Set<String> staleCorridors, List<WinterWatchReport> reports) {
            this(status, completedAt, failure, staleCorridors, reports, null);
        }
    }
}
