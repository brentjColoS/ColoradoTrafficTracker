package com.example.api_service;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

final class MainlineClosures {
    private static final Pattern CLOSED_ROAD = Pattern.compile(
        "(?:^|[.!?]\\s*|<br\\s*/?>\\s*)(?:the\\s+)?road(?:way)?\\s+(?:is\\s+)?closed"
            + "(?=\\s+(?:due to|expect delays|to all traffic)\\b|[.!?]|$)", Pattern.CASE_INSENSITIVE);
    private static final Set<String> TRAVEL_LANES = Set.of("left lane", "center lane", "right lane");

    private MainlineClosures() {}

    static List<String> directions(String corridor, String eventDirection, String sourceType,
                                   String description, JsonNode laneImpacts) {
        Set<String> applicable = switch (corridor == null ? "" : corridor) {
            case "I70" -> Set.of("E", "W");
            case "I25" -> Set.of("N", "S");
            default -> Set.of();
        };
        if (applicable.isEmpty()) return List.of();

        Set<String> closed = new LinkedHashSet<>();
        boolean partialInReportedDirection = false;
        String reported = direction(eventDirection);
        for (JsonNode impact : laneImpacts) {
            String side = direction(impact.path("direction").asText());
            if (!applicable.contains(side)) continue;
            int total = impact.path("laneCount").asInt();
            Set<String> mainline = new LinkedHashSet<>();
            for (JsonNode entry : impact.path("closedLaneTypes")) {
                String lane = entry.asText().strip().toLowerCase(Locale.ROOT);
                if (TRAVEL_LANES.contains(lane)) mainline.add(lane);
            }
            if (total > 0 && mainline.size() == total) closed.add(side);
            else if (!mainline.isEmpty() && (reported.isEmpty() || reported.equals(side))) {
                partialInReportedDirection = true;
            }
        }
        if (!closed.isEmpty()) return List.copyOf(closed);
        // Explicit CDOT road closures can omit the lane breakdown. Never infer
        // one from a generic closure category (which includes ramps).
        boolean explicit = "Safety Closure".equalsIgnoreCase(sourceType)
            || "Road Closure".equalsIgnoreCase(sourceType)
            || description != null && CLOSED_ROAD.matcher(description).find();
        if (!explicit || partialInReportedDirection) return List.of();
        return List.of(applicable.contains(reported) ? reported : "UNKNOWN");
    }

    private static String direction(String value) {
        return switch (value == null ? "" : value.strip().toLowerCase(Locale.ROOT)) {
            case "e", "east", "eastbound" -> "E";
            case "w", "west", "westbound" -> "W";
            case "n", "north", "northbound" -> "N";
            case "s", "south", "southbound" -> "S";
            default -> "";
        };
    }
}
