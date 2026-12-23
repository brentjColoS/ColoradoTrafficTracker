package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.example.api_service.WinterWatchSnapshotController.Snapshot;
import com.example.common.WinterWatchReport;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

class WinterWatchSnapshotControllerTest {
    private static final Instant NOW = Instant.parse("2026-12-08T19:00:00Z");
    private static final Duration MAX_AGE = Duration.ofMinutes(15);

    @Test
    @SuppressWarnings("unchecked")
    void aWarmReadSeedsTheFirstVisitButNeverReturnsNestedHistory() {
        var jdbc = mock(JdbcTemplate.class);
        var mapper = new ObjectMapper().findAndRegisterModules();
        var controller = new WinterWatchSnapshotController(jdbc, mapper, 900);
        var now = Instant.now().minusSeconds(5);
        var previous = List.of(movingCheck(now.minusSeconds(300), 40.1));
        var current = List.of(movingCheck(now, 40.14));
        when(jdbc.query(contains("from winter_watch_snapshot where singleton"), any(RowMapper.class)))
            .thenReturn(previous, current)
            .thenThrow(new IllegalStateException("temporary read error"))
            .thenReturn(current);
        controller.warm();
        var body = mapper.valueToTree(controller.current().getBody());
        assertThat(body.path("motionStart")).isEqualTo(mapper.valueToTree(previous.getFirst()));
        assertThat(body.path("motionStart").has("motionStart")).isFalse();
        assertThat(body.path("reports")).isEqualTo(mapper.valueToTree(current.getFirst().reports()));
        controller.warm();
        assertThat(mapper.valueToTree(controller.current().getBody()).has("motionStart")).isFalse();
    }

    private static Snapshot movingCheck(Instant at, double latitude) {
        var report = new WinterWatchReport("a", "I25", "NORTHBOUND", -105, latitude, 32.0, 0.0, at);
        return new Snapshot("FRESH", at, null, Set.of(), List.of(report));
    }

    @Test
    void distinguishesAnEmptyCompleteSnapshotFromAnUnavailableOrExpiredOne() {
        assertThat(classify(NOW, null, List.of()).status()).isEqualTo("FRESH");
        assertThat(WinterWatchSnapshotController.classify(NOW, NOW.minusSeconds(901), null, List.of(), NOW, MAX_AGE).status())
            .isEqualTo("STALE");
        assertThat(classify(null, "HTTP_500", List.of()).status()).isEqualTo("UNAVAILABLE");
        assertThat(classify(NOW.minusSeconds(901), null, List.of()).status()).isEqualTo("STALE");
    }

    @Test
    void preservesUsablePositionsOnFailureAndIdentifiesACorridorWithOnlyExpiredPositions() {
        var fresh = new WinterWatchReport("a", "I25", "UNKNOWN", -105, 40, 0.0, null, NOW);
        var expired = new WinterWatchReport("b", "I70", "WESTBOUND", -106, 39.6, 20.0, 270.0, NOW.minusSeconds(901));
        var snapshot = classify(NOW, "HTTP_500", List.of(fresh, expired));
        assertThat(snapshot.status()).isEqualTo("STALE");
        assertThat(snapshot.reports()).containsExactly(fresh);
        assertThat(snapshot.staleCorridors()).containsOnly("I70");
        assertThat(classify(NOW, null, List.of(expired)).status()).isEqualTo("STALE");
    }

    private static WinterWatchSnapshotController.Snapshot classify(Instant completed, String failure, List<WinterWatchReport> reports) {
        return WinterWatchSnapshotController.classify(completed, null, failure, reports, NOW, MAX_AGE);
    }
}
