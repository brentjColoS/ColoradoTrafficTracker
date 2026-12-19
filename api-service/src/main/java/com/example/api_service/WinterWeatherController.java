package com.example.api_service;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnProperty(name = "dashboard.winter-watch-live.enabled", havingValue = "true")
final class WinterWeatherController {
    private static final Logger log = LoggerFactory.getLogger(WinterWeatherController.class);
    private static final Duration INTERVAL = Duration.ofMinutes(5);
    private final Clock clock;
    private final Source source;
    private Instant nextRead = Instant.MIN;
    private CompletableFuture<Snapshot> cache = CompletableFuture.completedFuture(new Snapshot(List.of(), null, true));

    @FunctionalInterface
    interface Source {
        List<IemRoadWeather.Station> read(Instant now) throws IOException, InterruptedException;
    }

    record Snapshot(List<IemRoadWeather.Station> stations, Instant receivedAt, boolean failed) {
        Snapshot current(Instant now) {
            return new Snapshot(stations.stream()
                .filter(station -> !station.at().isAfter(now) && station.expiresAt() > now.toEpochMilli())
                .toList(), receivedAt, failed);
        }
    }

    WinterWeatherController() {
        this(Clock.systemUTC(), IemRoadWeather::read);
    }

    WinterWeatherController(Clock clock, Source source) {
        this.clock = clock;
        this.source = source;
    }

    @GetMapping("/dashboard-api/winter-watch/weather/observations")
    synchronized CompletableFuture<ResponseEntity<Snapshot>> observations() {
        Instant now = clock.instant();
        // One fetch per interval, including failures. No servlet threads wait on a cold source.
        if (cache.isDone() && !now.isBefore(nextRead)) {
            Snapshot previous = cache.join();
            nextRead = now.plus(INTERVAL);
            cache = CompletableFuture.supplyAsync(() -> refresh(now, previous), Thread::startVirtualThread);
        }
        return cache.thenApply(snapshot -> ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(snapshot.current(clock.instant())));
    }

    private Snapshot refresh(Instant now, Snapshot previous) {
        try {
            List<IemRoadWeather.Station> stations = source.read(now);
            return new Snapshot(stations, clock.instant(), false);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (IOException | RuntimeException error) {
            log.warn("IEM roadside weather refresh failed ({}); check the RWIS feed if the next refresh fails.",
                error.getClass().getSimpleName());
        }
        return new Snapshot(previous.stations(), previous.receivedAt(), true).current(clock.instant());
    }
}
