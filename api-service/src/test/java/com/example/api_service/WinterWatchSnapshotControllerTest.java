package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.common.WinterWatchReport;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class WinterWatchSnapshotControllerTest {
    private static final Instant NOW = Instant.parse("2026-12-08T19:00:00Z");
    private static final Duration MAX_AGE = Duration.ofMinutes(15);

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
