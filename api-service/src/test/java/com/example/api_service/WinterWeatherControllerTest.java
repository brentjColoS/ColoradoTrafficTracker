package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class WinterWeatherControllerTest {
    private static final Instant NOW = Instant.parse("2026-12-12T05:00:00Z");
    private static final RoadsideStation STATION = new RoadsideStation(
        "CO164", "I70", "Georgetown", List.of(-105.7041, 39.704), 23.5, null, 24.1, 0.0, null,
        "Snow", NOW.minusSeconds(6800), NOW.plusSeconds(400).toEpochMilli(), "IEM", null);
    private final TestClock clock = new TestClock();
    @TempDir Path directory;

    private Path writeWeather(boolean mountains, long checkAge) throws IOException {
        long at = clock.instant().minusSeconds(checkAge).getEpochSecond();
        String extra = mountains ? """
            ,{"code":"I70","marker":213.1,"updated":%d,"coordinates":[-106,39.7],"gust":0}
            """.formatted(at) : "";
        String snapshot = """
            {"stationsCheckedAt":%d,"stations":[
             {"code":"I25","marker":220,"updated":%d,"coordinates":[-105,40],"temperature":24}%s],
             "pavementCheckedAt":%d,"surface":[
             {"code":"I70","start":206,"end":213,"direction":"shared","label":"Snow","updated":%d}]}
            """.formatted(at, at, extra, at, at - 600);
        return Files.writeString(directory.resolve("current.json"), snapshot);
    }

    @Test
    void servesBothCorridorsAndSurfaceReportWithoutAnIowaRequest() throws IOException {
        var controller = new WinterWeatherController(clock, now -> {
            throw new AssertionError("IEM is unnecessary");
        }, writeWeather(true, 0));
        var result = controller.observations().join().getBody();
        assertThat(result.failed()).isFalse();
        assertThat(result.stationsCheckedAt()).isEqualTo(NOW);
        assertThat(result.receivedAt()).isEqualTo(NOW);
        assertThat(result.stations()).extracting(RoadsideStation::source).containsExactly("CDOT", "CDOT");
        assertThat(result.surface()).containsExactly(new CdotRoadWeather.Surface("I70", 206, 213,
            "shared", "Snow", NOW.minusSeconds(600), NOW.plusSeconds(1800).toEpochMilli()));
        assertThat(result.pavementCheckedAt()).isEqualTo(NOW);
    }

    @Test
    void fillsOnlyAnAbsentCorridorAndReturnsToCdotWithoutWaitingForIowaCacheExpiry() throws IOException {
        var calls = new AtomicInteger();
        var i25 = new RoadsideStation("CO037", "I25", "Berthoud", List.of(-104.9805, 40.3211), 34., 10., 22.,
            2., null, "Snow", NOW, NOW.plusSeconds(7200).toEpochMilli(), "IEM", null);
        var controller = new WinterWeatherController(clock, now -> {
            calls.incrementAndGet();
            return List.of(i25, STATION);
        }, writeWeather(false, 0));
        var mixed = controller.observations().join().getBody();
        assertThat(mixed.stations()).extracting(RoadsideStation::source).containsExactly("CDOT", "IEM");
        assertThat(mixed.stations().getFirst().gust()).isNull();
        assertThat(mixed.stations().getFirst().surface()).isNull();
        assertThat(mixed.stations().getLast()).isEqualTo(STATION);
        clock.advanceTo(1);
        writeWeather(true, 0);
        assertThat(controller.observations().join().getBody().stations()).extracting(RoadsideStation::source)
            .containsExactly("CDOT", "CDOT");
        clock.advanceTo(2);
        writeWeather(false, 0);
        var partial = controller.observations().join().getBody();
        assertThat(partial.stations()).hasSize(2);
        assertThat(partial.stations().getFirst().at()).isEqualTo(NOW.plusSeconds(2));
        assertThat(partial.stations().getLast()).isEqualTo(STATION);
        assertThat(calls).hasValue(1);
    }

    @Test
    void aDelayedFallbackCannotReviveExpiredStationsOrPavementChecks() throws IOException {
        var controller = new WinterWeatherController(clock, now -> {
            clock.advanceTo(5);
            return List.of(STATION);
        }, writeWeather(false, 1795));
        var result = controller.observations().join().getBody();
        assertThat(result.stations()).containsExactly(STATION);
        assertThat(result.stationsCheckedAt()).isNull();
        assertThat(result.pavementCheckedAt()).isNull();
        assertThat(result.surface()).isEmpty();
    }

    @Test
    void aPendingFallbackCannotReplaceNewCdotReadings() throws IOException {
        var controller = new WinterWeatherController(clock, now -> {
            clock.advanceTo(1);
            writeWeather(true, 0);
            throw new IOException("Offline");
        }, writeWeather(false, 0));
        var result = controller.observations().join().getBody();
        assertThat(result.failed()).isFalse();
        assertThat(result.stations()).extracting(RoadsideStation::source).containsExactly("CDOT", "CDOT");
        assertThat(result.stationsCheckedAt()).isEqualTo(NOW.plusSeconds(1));
    }

    @Test
    void fallbackFailureDoesNotSuppressCurrentRoadConditions() throws IOException {
        var controller = new WinterWeatherController(clock, now -> {
            throw new IOException("Offline");
        }, writeWeather(false, 1500));
        var result = controller.observations().join().getBody();
        assertThat(result.failed()).isTrue();
        assertThat(result.stations()).isEmpty();
        assertThat(result.surface()).hasSize(1);
        assertThat(result.pavementCheckedAt()).isEqualTo(NOW.minusSeconds(1500));
    }

    @Test
    void sharesTheLiveWatchGateAndServesUtcObservationsSeparatelyFromReceiptTime() {
        var runner = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(JacksonAutoConfiguration.class))
            .withUserConfiguration(WinterWeatherController.class);
        runner.run(context -> assertThat(context).doesNotHaveBean(WinterWeatherController.class));
        runner.withPropertyValues("dashboard.winter-watch-live.enabled=true").run(context -> {
            assertThat(context).hasSingleBean(WinterWeatherController.class);
            var controller = new WinterWeatherController(clock, now -> List.of(STATION), directory.resolve("missing"));
            var mvc = MockMvcBuilders.standaloneSetup(controller)
                .setMessageConverters(new MappingJackson2HttpMessageConverter(context.getBean(ObjectMapper.class))).build();
            var pending = mvc.perform(get("/dashboard-api/winter-watch/weather/observations"))
                .andExpect(request().asyncStarted()).andReturn();
            mvc.perform(asyncDispatch(pending))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.failed").value(false))
                .andExpect(jsonPath("$.receivedAt").value(NOW.toString()))
                .andExpect(jsonPath("$.stations[0].at").value(STATION.at().toString()))
                .andExpect(jsonPath("$.stations[0].source").value("IEM"))
                .andExpect(jsonPath("$.surface").isEmpty())
                .andExpect(jsonPath("$.stations[0].temperature").value(23.5))
                .andExpect(jsonPath("$.stations[0].expiresAt").value(STATION.expiresAt()));
        });
    }

    @Test
    void requestsArrivingDuringAColdReadShareOnePendingResult() throws Exception {
        var calls = new AtomicInteger();
        var started = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var controller = new WinterWeatherController(clock, now -> {
            calls.incrementAndGet();
            started.countDown();
            if (!release.await(5, TimeUnit.SECONDS)) throw new IOException("Test caller did not release reader");
            return List.of(STATION);
        }, directory.resolve("missing"));
        assertThat(calls).hasValue(0);
        var first = controller.observations();
        try {
            assertThat(started.await(3, TimeUnit.SECONDS)).isTrue();
            var peers = IntStream.range(0, 20).mapToObj(i -> controller.observations()).toList();
            assertThat(peers).allMatch(peer -> !peer.isDone());
            release.countDown();
            var result = first.get(3, TimeUnit.SECONDS);
            assertThat(result.getBody().stations()).containsExactly(STATION);
            for (var peer : peers) assertThat(peer.get(3, TimeUnit.SECONDS)).isEqualTo(result);
            assertThat(calls).hasValue(1);
        } finally {
            release.countDown();
        }
    }

    @Test
    void failuresBackOffWithoutChangingStationAgeAndTheNextGoodReadRecovers() {
        var calls = new AtomicInteger();
        var controller = new WinterWeatherController(clock, now -> switch (calls.incrementAndGet()) {
            case 1 -> List.of(STATION);
            case 2 -> throw new IOException("Test outage");
            default -> List.of();
        }, directory.resolve("missing"));
        var current = controller.observations().join().getBody();
        clock.advanceTo(299);
        assertThat(controller.observations().join().getBody()).isEqualTo(current);
        clock.advanceTo(300);
        var failed = controller.observations().join().getBody();
        assertThat(failed.failed()).isTrue();
        assertThat(failed.receivedAt()).isEqualTo(NOW);
        assertThat(failed.stations()).containsExactly(STATION);
        clock.advanceTo(400);
        assertThat(controller.observations().join().getBody().stations()).isEmpty();
        assertThat(calls).hasValue(2);
        clock.advanceTo(600);
        var recovered = controller.observations().join().getBody();
        assertThat(recovered.failed()).isFalse();
        assertThat(recovered.receivedAt()).isEqualTo(NOW.plusSeconds(600));
        assertThat(recovered.stations()).isEmpty();
        assertThat(calls).hasValue(3);
    }

    @Test
    void interruptedColdReadIsNotReportedAsASuccessfulEmptyResult() {
        var controller = new WinterWeatherController(clock, now -> { throw new InterruptedException(); }, directory.resolve("missing"));
        var result = controller.observations().join().getBody();
        assertThat(result.failed()).isTrue();
        assertThat(result.receivedAt()).isNull();
        assertThat(result.stations()).isEmpty();
    }

    private static final class TestClock extends Clock {
        private Instant time = NOW;

        void advanceTo(int seconds) { time = NOW.plusSeconds(seconds); }
        @Override public Instant instant() { return time; }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(time, zone); }
    }
}
