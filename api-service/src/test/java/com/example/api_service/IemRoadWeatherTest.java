package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class IemRoadWeatherTest {
    private static final Instant NOW = Instant.parse("2026-12-12T05:00:00Z");
    private static final String HEADER = "station\tobtime\ttmpf\ttfs0\ttfs0_text\tsknt\tgust\tvsby\tpcpn\n";
    private static final String SAMPLE = "CO071\t2026-12-12 04:40:00\t27\t31\tWet Below Freezing\t0\t14\t1.2\t\n";

    @Test
    void requestsOnlyTheSelectedStationsAndOneRollingWindowInUtc() {
        assertThat(IemRoadWeather.uri(NOW.plusSeconds(299)).toString()).isEqualTo(
            "https://mesonet.agron.iastate.edu/cgi-bin/request/rwis.py?network=CO_RWIS"
            + "&stations=CO010,CO037,CO065,CO071,CO158,CO164&src=atmos&tz=UTC&what=txt&delim=tab"
            + "&sts=2026-12-12T03:00:00Z&ets=2026-12-12T05:05:00Z");
    }

    @Test
    void keepsTheLatestUsableReadingInAnyOrderAndPreservesTheActualSurfaceLabel() throws Exception {
        String body = HEADER + SAMPLE.replace("04:40", "04:10") + SAMPLE
            + SAMPLE.replace("04:40", "04:20") + SAMPLE.replace("04:40", "05:01")
            + "CO071\t2026-12-12 04:55:00\t-9999\t\tM\t-3\t194\t\t\n";
        var readings = IemRoadWeather.parse(body.replace("\n", "\r\n"), NOW);
        assertThat(readings).hasSize(1);
        var station = readings.getFirst();
        assertThat(station.key()).isEqualTo("CO071");
        assertThat(station.name()).isEqualTo("Floyd Hill");
        assertThat(station.code()).isEqualTo("I70");
        assertThat(station.source()).isEqualTo("IEM");
        assertThat(station.marker()).isNull();
        assertThat(station.coordinates()).containsExactly(-105.41, 39.7209);
        assertThat(station.at()).isEqualTo(NOW.minusSeconds(1200));
        assertThat(station.expiresAt()).isEqualTo(NOW.plusSeconds(6000).toEpochMilli());
        assertThat(station.surface()).isEqualTo("Wet Below Freezing");
        assertThat(station.temperature()).isEqualTo(31);
        assertThat(station.airF()).isEqualTo(27);
        assertThat(station.gust()).isEqualTo(16.1);
        assertThat(station.windMph()).isZero();
        assertThat(station.visibilityMiles()).isEqualTo(1.2);
    }

    @Test
    void excludesUnknownStationsExpiredReadingsAndInvalidTimesWithoutInventingMeasurements() throws Exception {
        String body = HEADER + SAMPLE.replace("CO071", "CO999") + SAMPLE.replace("04:40", "03:00")
            + SAMPLE.replace("04:40", "02:59") + SAMPLE.replace("12-12", "02-30")
            + "CO037\t2026-12-12 05:00:00\t0\tNaN\t<script>\t\t\t-9999\t0\n";
        var station = IemRoadWeather.parse(body, NOW).getFirst();
        assertThat(station.name()).isEqualTo("Berthoud");
        assertThat(station.code()).isEqualTo("I25");
        assertThat(station.airF()).isZero();
        assertThat(station.temperature()).isNull();
        assertThat(station.gust()).isNull();
        assertThat(station.windMph()).isNull();
        assertThat(station.visibilityMiles()).isNull();
        assertThat(station.surface()).isNull();
        assertThat(IemRoadWeather.parse(body, NOW)).hasSize(1);
    }

    @Test
    void distinguishesAnEmptyResultFromATruncatedOrInvalidFeed() throws Exception {
        assertThat(IemRoadWeather.parse("Sorry, no results found for query!\n", NOW)).isEmpty();
        assertThat(IemRoadWeather.parse(HEADER, NOW)).isEmpty();
        assertThat(IemRoadWeather.parse(HEADER + SAMPLE.repeat(400), NOW)).hasSize(1);
        for (String body : new String[]{"", "\n", "<html>unavailable</html>", HEADER + SAMPLE + "CO071\tpartial",
            HEADER + SAMPLE.repeat(401)}) {
            assertThatThrownBy(() -> IemRoadWeather.parse(body, NOW)).isInstanceOf(IOException.class);
        }
    }
}
