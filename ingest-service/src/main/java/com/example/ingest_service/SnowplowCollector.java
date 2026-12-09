package com.example.ingest_service;

import com.example.common.WinterWatchReport;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "traffic.cdot-snowplows.enabled", havingValue = "true")
final class SnowplowCollector {
    private static final Logger log = LoggerFactory.getLogger(SnowplowCollector.class);
    private final SnowplowCollectionProps options;
    private final CdotProps cdot;
    private final CdotSnowplowClient client;
    private final RoutesClient routes;
    private final TrafficSchedulerLease lease;
    private final SnowplowSnapshotWriter snapshots;

    SnowplowCollector(SnowplowCollectionProps options, CdotProps cdot, CdotSnowplowClient client,
        RoutesClient routes, TrafficSchedulerLease lease, SnowplowSnapshotWriter snapshots) {
        this.options = options;
        this.cdot = cdot;
        this.client = client;
        this.routes = routes;
        this.lease = lease;
        this.snapshots = snapshots;
        if (cdot.apiKey() == null || cdot.apiKey().isBlank()) {
            throw new IllegalArgumentException("Configure the CDOT subscription before enabling snowplow collection");
        }
    }

    @Scheduled(initialDelay = 30_000, fixedDelay = 30_000, scheduler = "snowplowTaskScheduler")
    void poll() {
        Duration interval = Duration.ofSeconds(options.pollSeconds());
        Duration leaseTimeout = Duration.ofSeconds(Math.max(120, options.pollSeconds()));
        lease.tryRun("cdot-snowplows", interval, leaseTimeout, this::pollOnce);
    }

    void pollOnce() {
        Instant attemptedAt = Instant.now();
        SnowplowCorridorMatcher matcher;
        try {
            matcher = new SnowplowCorridorMatcher(routes.fetchCorridors().block(Duration.ofSeconds(15)));
        } catch (RuntimeException error) {
            recordFailure(attemptedAt, "CORRIDOR_GEOMETRY_UNAVAILABLE");
            return;
        }
        CdotSnowplowClient.CompleteFeed feed;
        try {
            feed = client.fetch(cdot.apiKey(), options.pageSize(), options.maxPages(), attemptedAt);
        } catch (CdotSnowplowClient.ReadFailure error) {
            recordFailure(attemptedAt, error.getMessage());
            return;
        }
        Mac identity = identityMac(cdot.apiKey());
        var matched = new ArrayList<WinterWatchReport>();
        for (var observation : feed.observations()) {
            matcher.match(observation).ifPresent(assignment -> matched.add(new WinterWatchReport(
                HexFormat.of().formatHex(identity.doFinal(observation.id().getBytes(StandardCharsets.UTF_8)), 0, 16),
                assignment.corridor(), assignment.direction(), observation.longitude(), observation.latitude(),
                observation.speed(), observation.bearing(), observation.observedAt())));
        }
        if (matched.isEmpty() && feed.unusablePlows() > 0) {
            recordFailure(attemptedAt, "INCOMPLETE_PLOW_POSITIONS");
            return;
        }
        Instant latestSource = feed.observations().stream().map(CdotSnowplowPage.Observation::observedAt)
            .max(Comparator.naturalOrder()).orElse(null);
        snapshots.publish(attemptedAt, Instant.now(), latestSource, matched);
        log.info("CDOT snowplow snapshot published ({} unique plows, {} corridor matches, {} invalid positions)",
            feed.observations().size(), matched.size(), feed.unusablePlows());
    }

    private void recordFailure(Instant attemptedAt, String reason) {
        snapshots.recordFailure(attemptedAt, reason);
        log.warn("CDOT snowplow refresh failed ({}). Check the feed and corridor geometry; the previous snapshot is retained.", reason);
    }

    private static Mac identityMac(String subscription) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(("winter-watch:" + subscription).getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return mac;
        } catch (GeneralSecurityException error) {
            throw new IllegalStateException("Snowplow identity hashing unavailable");
        }
    }
}
