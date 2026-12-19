package com.example.api_service;

import java.io.FileNotFoundException;
import java.io.IOException;
import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnProperty(name = "dashboard.winter-watch-live.enabled", havingValue = "true")
final class WinterRadarController {
    private static final DateTimeFormatter PATH = DateTimeFormatter.ofPattern("uuuu/MM/dd").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("uuuuMMddHHmm").withZone(ZoneOffset.UTC);
    private static final Duration CADENCE = Duration.ofMinutes(5);
    private static final Duration MAX_AGE = Duration.ofMinutes(20);
    private final Clock clock;
    private final Source source;
    private static final Logger log = LoggerFactory.getLogger(WinterRadarController.class);
    private CompletableFuture<Void> pending = CompletableFuture.completedFuture(null);
    private Instant nextCheck = Instant.MIN;
    private volatile Frame current;
    private volatile Frame previous;

    WinterRadarController() {
        this(Clock.systemUTC(), WinterRadarController::load);
    }

    WinterRadarController(Clock clock, Source source) {
        this.clock = clock;
        this.source = source;
    }

    @GetMapping("/dashboard-api/winter-watch/weather/radar")
    synchronized CompletableFuture<ResponseEntity<Metadata>> radar() {
        Instant now = clock.instant();
        if (pending.isDone() && !now.isBefore(nextCheck)) {
            nextCheck = now.plus(CADENCE);
            Instant time = Instant.ofEpochSecond(now.getEpochSecond() / 300 * 300).minus(CADENCE);
            pending = CompletableFuture.runAsync(() -> checkPublished(time), Thread::startVirtualThread);
        }
        return pending.thenApply(ignored -> metadata());
    }

    private void checkPublished(Instant time) {
        try {
            try {
                refresh(time);
            } catch (FileNotFoundException notPublished) {
                refresh(time.minus(CADENCE));
            }
        } catch (IOException | RuntimeException error) {
            log.warn("Radar refresh failed ({}); check IEM mosaic availability if this persists.",
                error.getClass().getSimpleName());
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        }
    }

    private ResponseEntity<Metadata> metadata() {
        Frame frame = current;
        if (!usable(frame)) return ResponseEntity.status(503).cacheControl(CacheControl.noStore()).build();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Metadata(
            frame.at(), frame.at().plus(MAX_AGE).toEpochMilli(), WinterRadar.BOUNDS, frame.name()));
    }

    private void refresh(Instant at) throws IOException, InterruptedException {
        if (current != null && !current.at().isBefore(at)) return;
        String name = "n0q_" + TIME.format(at);
        byte[] data = source.read(at, name);
        previous = current;
        current = new Frame(at, name + ".png", data);
    }

    private static byte[] load(Instant at, String name) throws IOException, InterruptedException {
        String base = "https://mesonet.agron.iastate.edu/archive/data/" + PATH.format(at) + "/GIS/uscomp/" + name;
        // Even with a publication-lag fallback, leave room in the 15-second MVC timeout for decoding.
        byte[] world = IemHttp.get(URI.create(base + ".wld"), 512, Duration.ofSeconds(2));
        return WinterRadar.crop(IemHttp.get(URI.create(base + ".png"), 8_000_000, Duration.ofSeconds(4)), world);
    }

    private boolean usable(Frame frame) {
        return frame != null && clock.instant().isBefore(frame.at().plus(MAX_AGE));
    }

    // An image path can only read a small, already rendered frame, never initiate an upstream fetch.
    @GetMapping("/dashboard-api/winter-watch/weather/radar/{file}")
    ResponseEntity<byte[]> image(@PathVariable("file") String file) {
        Frame frame = current;
        if (frame == null || !frame.name().equals(file)) frame = previous;
        if (!usable(frame) || !frame.name().equals(file)) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
            .contentType(MediaType.IMAGE_PNG).body(frame.png());
    }

    interface Source {
        byte[] read(Instant at, String name) throws IOException, InterruptedException;
    }

    record Metadata(Instant at, long expiresAt, List<Double> bounds, String image) {}
    private record Frame(Instant at, String name, byte[] png) {}
}
