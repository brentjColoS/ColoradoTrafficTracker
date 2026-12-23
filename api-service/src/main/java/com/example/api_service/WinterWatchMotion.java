package com.example.api_service;

import com.example.api_service.WinterWatchSnapshotController.Snapshot;
import com.example.common.WinterWatchReport;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Set;

/** One live check plus only the matching starts of its still-playable legs. */
final class WinterWatchMotion {
    private static final Duration MAX_GAP = Duration.ofSeconds(450);
    private Snapshot latest;

    synchronized void clear() {
        latest = null;
    }

    synchronized Snapshot attach(Snapshot current, Instant now, Duration maxAge) {
        Instant end = current.completedAt();
        // A request and the warmer can finish their database reads in reverse order.
        if (latest != null && end != null && end.isBefore(latest.completedAt())) return current;
        if (!"FRESH".equals(current.status()) || current.reports().isEmpty() || end == null || end.isAfter(now)) {
            latest = null;
            return current;
        }
        Snapshot prior = latest != null && end.equals(latest.completedAt()) ? latest.motionStart() : latest;
        Snapshot start = prior == null ? null : match(prior, current, now, now.minus(maxAge));
        latest = start == null ? current : new Snapshot(current.status(), end, current.failure(),
            current.staleCorridors(), current.reports(), start);
        return latest;
    }

    private static Snapshot match(Snapshot prior, Snapshot current, Instant now, Instant cutoff) {
        Instant start = prior.completedAt(), end = current.completedAt();
        Duration gap = Duration.between(start, end);
        if (start.isBefore(cutoff) || gap.compareTo(MAX_GAP) > 0 || !now.isBefore(end.plus(gap))) return null;

        var byId = new HashMap<String, WinterWatchReport>();
        for (var report : current.reports()) {
            if (moving(report, end)) byId.put(report.id(), report);
        }
        var matches = prior.reports().stream().filter(old -> {
            var next = byId.get(old.id());
            return next != null && moving(old, start) && !old.observedAt().isBefore(cutoff)
                && old.route().equals(next.route()) && old.direction().equals(next.direction())
                && next.observedAt().isAfter(old.observedAt())
                && !next.observedAt().isAfter(old.observedAt().plus(MAX_GAP))
                && (old.longitude() != next.longitude() || old.latitude() != next.latitude());
        }).toList();
        // Rebuild instead of keeping the previous response, which could itself have a start.
        return matches.isEmpty() ? null : new Snapshot("FRESH", start, null, Set.of(), matches);
    }

    private static boolean moving(WinterWatchReport report, Instant check) {
        return report.speed() != null && report.speed() > 0 && report.speed() <= 100
            && !report.observedAt().isAfter(check) && !report.observedAt().isBefore(check.minus(MAX_GAP))
            && switch (report.route()) {
                case "I25" -> "NORTHBOUND".equals(report.direction()) || "SOUTHBOUND".equals(report.direction());
                case "I70" -> "EASTBOUND".equals(report.direction()) || "WESTBOUND".equals(report.direction());
                default -> false;
            };
    }
}
