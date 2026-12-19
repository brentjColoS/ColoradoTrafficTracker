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
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class WinterWeatherControllerTest {
    private static final Instant NOW = Instant.parse("2026-12-12T05:00:00Z");
    private static final IemRoadWeather.Station STATION = new IemRoadWeather.Station(
        "CO164", "I70", "Georgetown", List.of(-105.7041, 39.704), 23.5, null, 24.1, 0.0, null,
        "Snow", NOW.minusSeconds(6800), NOW.plusSeconds(400).toEpochMilli());
    private final TestClock clock = new TestClock();

    @Test
    void sharesTheLiveWatchGateAndServesUtcObservationsSeparatelyFromReceiptTime() {
        var runner = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(JacksonAutoConfiguration.class))
            .withUserConfiguration(WinterWeatherController.class);
        runner.run(context -> assertThat(context).doesNotHaveBean(WinterWeatherController.class));
        runner.withPropertyValues("dashboard.winter-watch-live.enabled=true").run(context -> {
            assertThat(context).hasSingleBean(WinterWeatherController.class);
            var controller = new WinterWeatherController(clock, now -> List.of(STATION));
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
        });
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
        });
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
        var controller = new WinterWeatherController(clock, now -> { throw new InterruptedException(); });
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
