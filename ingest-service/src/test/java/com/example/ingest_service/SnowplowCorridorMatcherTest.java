package com.example.ingest_service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SnowplowCorridorMatcherTest {
    private final SnowplowCorridorMatcher matcher = new SnowplowCorridorMatcher(List.of(
        route("I25", 40, -105.01, 40.01, -105, "NORTHBOUND", "SOUTHBOUND"),
        route("I70", 40, -105.02, 40, -105, "EASTBOUND", "WESTBOUND")));

    @Test
    void orientsGeometryToTravelDirectionEvenWhenBothPathsHaveTheSameDigitizingOrder() {
        assertThat(matcher.match(report(40, -105.015, 35.0, 270.0)))
            .contains(new SnowplowCorridorMatcher.Assignment("I70", "WESTBOUND"));
        assertThat(matcher.match(report(40.005, -105.005, 35.0, 38.0)))
            .contains(new SnowplowCorridorMatcher.Assignment("I25", "NORTHBOUND"));
    }

    @Test
    void rejectsAmbiguousJunctionsParallelOffsetsAndPointsPastTheRouteExtent() {
        assertThat(matcher.match(report(40.00004, -105.00996, 0.0, 90.0))).isEmpty();
        assertThat(matcher.match(report(40.0004, -105.015, 35.0, 270.0))).isEmpty();
        assertThat(matcher.match(report(40, -105.0201, 35.0, 270.0))).isEmpty();
        assertThat(matcher.match(report(40, -105.015, 35.0, 0.0))).isEmpty();
        assertThat(matcher.match(report(40, -105.015, 0.0, 270.0)))
            .contains(new SnowplowCorridorMatcher.Assignment("I70", "UNKNOWN"));
    }

    private static CdotSnowplowPage.Observation report(double lat, double lon, Double speed, Double bearing) {
        return new CdotSnowplowPage.Observation("fixture", lon, lat, speed, bearing, Instant.EPOCH);
    }

    private static TrafficProps.Corridor route(String name, double lat1, double lon1, double lat2, double lon2,
        String direction1, String direction2) {
        List<double[]> geometry = List.of(new double[]{lat1, lon1}, new double[]{lat2, lon2});
        return new TrafficProps.Corridor(name, name, name, direction1, direction2, null, null, List.of(),
            null, null, null, null, Map.of(direction1, geometry, direction2, geometry));
    }
}
