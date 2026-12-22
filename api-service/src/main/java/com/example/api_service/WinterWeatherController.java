package com.example.api_service;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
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
    private final Path weatherFile;
    private Instant nextRead = Instant.MIN;
    private CompletableFuture<Fallback> cache = CompletableFuture.completedFuture(new Fallback(List.of(), null, true));

    @FunctionalInterface
    interface Source {
        List<RoadsideStation> read(Instant now) throws IOException, InterruptedException;
    }

    private record Fallback(List<RoadsideStation> stations, Instant receivedAt, boolean failed) {}

    record Snapshot(List<RoadsideStation> stations, Instant receivedAt, boolean failed,
                    Instant stationsCheckedAt, List<CdotRoadWeather.Surface> surface, Instant pavementCheckedAt) {}

    WinterWeatherController() {
        this(Clock.systemUTC(), IemRoadWeather::read, Path.of("/run/ctt-winter/current.json"));
    }

    WinterWeatherController(Clock clock, Source source, Path weatherFile) {
        this.clock = clock;
        this.source = source;
        this.weatherFile = weatherFile;
    }

    @GetMapping("/dashboard-api/winter-watch/weather/observations")
    CompletableFuture<ResponseEntity<Snapshot>> observations() {
        Instant now = clock.instant();
        CdotRoadWeather local = CdotRoadWeather.read(weatherFile, now);
        if (local.coversBoth()) return CompletableFuture.completedFuture(direct(local));
        return fallback(now).thenApply(iem -> {
            // The local snapshot can expire or be replaced while an IEM request is in flight.
            Instant sent = clock.instant();
            CdotRoadWeather current = CdotRoadWeather.read(weatherFile, sent);
            if (current.coversBoth()) return direct(current);
            var stations = new ArrayList<>(current.stations());
            for (var station : iem.stations()) {
                if (!current.covers(station.code()) && !station.at().isAfter(sent) && station.expiresAt() > sent.toEpochMilli()) {
                    stations.add(station);
                }
            }
            return response(current, List.copyOf(stations), iem.receivedAt(), iem.failed());
        });
    }

    private ResponseEntity<Snapshot> direct(CdotRoadWeather weather) {
        return response(weather, weather.stations(), weather.stationsCheckedAt(), false);
    }

    private ResponseEntity<Snapshot> response(CdotRoadWeather weather, List<RoadsideStation> stations,
                                              Instant receivedAt, boolean failed) {
        var snapshot = new Snapshot(stations, receivedAt, failed, weather.stationsCheckedAt(),
            weather.surface(), weather.pavementCheckedAt());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(snapshot);
    }

    private synchronized CompletableFuture<Fallback> fallback(Instant now) {
        // One fetch per interval, including failures. No servlet threads wait on a cold source.
        if (cache.isDone() && !now.isBefore(nextRead)) {
            Fallback previous = cache.join();
            nextRead = now.plus(INTERVAL);
            cache = CompletableFuture.supplyAsync(() -> refresh(now, previous), Thread::startVirtualThread);
        }
        return cache;
    }

    private Fallback refresh(Instant now, Fallback previous) {
        try {
            return new Fallback(source.read(now), clock.instant(), false);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (IOException | RuntimeException error) {
            log.warn("IEM roadside weather refresh failed ({}); check the RWIS feed if the next refresh fails.",
                error.getClass().getSimpleName());
        }
        return new Fallback(previous.stations(), previous.receivedAt(), true);
    }
}
