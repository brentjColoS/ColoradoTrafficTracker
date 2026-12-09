package com.example.ingest_service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;

final class SnowplowCorridorMatcher {
    private static final double ROAD_DISTANCE_METERS = 30;
    private static final double STATIONARY_DISTANCE_METERS = 15;
    private static final double AMBIGUITY_METERS = 15;
    private static final double HEADING_TOLERANCE = 45;
    private static final Map<String, List<String>> TRACKED = Map.of(
        "I25", List.of("NORTHBOUND", "SOUTHBOUND"), "I70", List.of("EASTBOUND", "WESTBOUND"));

    private final List<Route> routes;

    SnowplowCorridorMatcher(List<TrafficProps.Corridor> catalog) {
        List<Route> available = new ArrayList<>();
        for (var corridor : TRACKED.entrySet()) {
            var configured = catalog.stream().filter(item -> corridor.getKey().equals(item.name())).findFirst().orElseThrow();
            for (String direction : corridor.getValue()) {
                available.add(new Route(corridor.getKey(), direction,
                    new CorridorPathProjector(inTravelOrder(configured.directionalRoutes().get(direction), direction))));
            }
        }
        routes = List.copyOf(available);
    }

    Optional<Assignment> match(CdotSnowplowPage.Observation report) {
        double[] point = {report.latitude(), report.longitude()};
        boolean movingWithBearing = report.speed() != null && report.speed() > 0 && report.bearing() != null;
        double tolerance = movingWithBearing ? ROAD_DISTANCE_METERS : STATIONARY_DISTANCE_METERS;
        List<Candidate> nearby = new ArrayList<>();
        for (Route route : routes) {
            var projection = route.geometry().project(point);
            if (projection.distanceMeters() > tolerance || projection.alongRouteMeters() <= 0
                || projection.alongRouteMeters() >= route.geometry().routeLengthMeters()) continue;
            if (movingWithBearing && headingDifference(report.bearing(), route.geometry().bearingAt(projection)) > HEADING_TOLERANCE) continue;
            nearby.add(new Candidate(route, projection.distanceMeters()));
        }
        nearby.sort(Comparator.comparingDouble(Candidate::distance));
        if (nearby.isEmpty()) return Optional.empty();
        Candidate best = nearby.getFirst();
        if (nearby.stream().anyMatch(other -> !other.route().code().equals(best.route().code())
                && other.distance() - best.distance() < AMBIGUITY_METERS)) return Optional.empty();
        return Optional.of(new Assignment(best.route().code(), movingWithBearing ? best.route().direction() : "UNKNOWN"));
    }

    private static List<double[]> inTravelOrder(List<double[]> route, String direction) {
        if (route == null || route.size() < 2) throw new IllegalArgumentException("Missing directional geometry");
        // Directional route resources can share digitizing order, including the two I-70 paths.
        int axis = direction.equals("NORTHBOUND") || direction.equals("SOUTHBOUND") ? 0 : 1;
        boolean increases = route.getLast()[axis] > route.getFirst()[axis];
        boolean shouldIncrease = direction.equals("NORTHBOUND") || direction.equals("EASTBOUND");
        return increases == shouldIncrease ? route : route.reversed();
    }

    private static double headingDifference(double first, double second) {
        return Math.abs((first - second + 540) % 360 - 180);
    }

    record Assignment(String corridor, String direction) {}
    private record Route(String code, String direction, CorridorPathProjector geometry) {}
    private record Candidate(Route route, double distance) {}
}
