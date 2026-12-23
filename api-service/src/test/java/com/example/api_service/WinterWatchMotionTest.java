package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.api_service.WinterWatchSnapshotController.Snapshot;
import com.example.common.WinterWatchReport;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class WinterWatchMotionTest {
    private static final Instant NOW = Instant.parse("2026-12-22T18:00:00Z");
    private static final Duration AGE = Duration.ofMinutes(15);
    private final WinterWatchMotion motion = new WinterWatchMotion();

    @Test
    void repeatedAndOutOfOrderReadsDoNotAdvanceOrRewindThePair() {
        var a = check(-600, moving("a", -600));
        var b = check(-300, moving("a", -300));
        var c = check(0, moving("a", 0));
        assertThat(motion.attach(a, a.completedAt(), AGE).motionStart()).isNull();
        assertThat(motion.attach(b, b.completedAt(), AGE).motionStart()).isEqualTo(a);
        assertThat(motion.attach(a, b.completedAt(), AGE).motionStart()).isNull();
        assertThat(motion.attach(b, NOW.minusSeconds(1), AGE).motionStart()).isEqualTo(a);
        assertThat(motion.attach(c, NOW, AGE).motionStart()).isEqualTo(b);
        assertThat(motion.attach(c, NOW.plusSeconds(299), AGE).motionStart()).isEqualTo(b);
        assertThat(motion.attach(c, NOW.plusSeconds(300), AGE).motionStart()).isNull();
    }

    @Test
    void onlyMovingMatchesWithAdvancingRecentFixesLeaveTheSidecar() {
        var retained = moving("a", -300);
        motion.attach(check(-300, retained, moving("gone", -300), moving("turn", -300),
            moving("stop", -300), moving("repeat", -300), moving("late", -451), moving("same", -300)),
            NOW.minusSeconds(300), AGE);
        var current = check(0, moving("a", 0), moving("new", 0), moving("repeat", -300), moving("late", 0),
            new WinterWatchReport("turn", "I70", "EASTBOUND", -105, 39.7, 10.0, 90.0, NOW),
            new WinterWatchReport("stop", "I70", "WESTBOUND", -105, 39.7, 0.0, null, NOW),
            new WinterWatchReport("same", "I70", "WESTBOUND", retained.longitude(), 39.7, 20.0, 270.0, NOW));
        var response = motion.attach(current, NOW, AGE);
        assertThat(response.reports()).isEqualTo(current.reports());
        assertThat(response.motionStart()).isEqualTo(check(-300, retained));
    }

    @Test
    void noSeedAcrossAnEmptyFailedOrMissedCheck() {
        var first = check(-300, moving("a", -300));
        var last = check(0, moving("a", 0));
        for (var breakInFeed : List.of(check(-150),
            new Snapshot("STALE", first.completedAt(), "HTTP_500", Set.of(), first.reports()),
            new Snapshot("UNAVAILABLE", null, null, Set.of(), List.of()))) {
            var fresh = new WinterWatchMotion();
            fresh.attach(first, first.completedAt(), AGE);
            assertThat(fresh.attach(breakInFeed, NOW, AGE)).isEqualTo(breakInFeed);
            assertThat(fresh.attach(last, NOW, AGE).motionStart()).isNull();
        }
        motion.attach(check(-451, moving("a", -451)), NOW.minusSeconds(451), AGE);
        assertThat(motion.attach(last, NOW, AGE).motionStart()).isNull();
    }

    @Test
    void previousPositionExpiresEvenBeforePlaybackEnds() {
        var previous = check(-300, moving("a", -360));
        var current = check(0, moving("a", 0));
        motion.attach(previous, previous.completedAt(), AGE);
        assertThat(motion.attach(current, NOW, Duration.ofSeconds(360)).motionStart()).isEqualTo(previous);
        assertThat(motion.attach(current, NOW.plusSeconds(1), Duration.ofSeconds(360)).motionStart()).isNull();
    }

    private static Snapshot check(int second, WinterWatchReport... reports) {
        return new Snapshot("FRESH", NOW.plusSeconds(second), null, Set.of(), List.of(reports));
    }

    private static WinterWatchReport moving(String id, int second) {
        return new WinterWatchReport(id, "I70", "WESTBOUND", -105.6 - second / 10000.0, 39.7, 20.0, 270.0,
            NOW.plusSeconds(second));
    }
}
