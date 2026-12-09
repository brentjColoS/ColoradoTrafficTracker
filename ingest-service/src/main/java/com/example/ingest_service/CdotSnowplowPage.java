package com.example.ingest_service;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

record CdotSnowplowPage(List<Observation> observations, int records, int unusablePlows, String nextOffset) {

    record Observation(String id, double longitude, double latitude, Double speed, Double bearing, Instant observedAt) {}

    static CdotSnowplowPage parse(JsonNode root, String header, int limit, Instant receivedAt) {
        JsonNode features = root.path("features");
        if (!features.isArray() || features.size() > limit) throw invalid();
        String offset = offset(header);
        if (features.isEmpty() && offset != null) throw invalid();
        List<Observation> observations = new ArrayList<>();
        int unusable = 0;
        for (JsonNode feature : features) {
            JsonNode location = feature.path("avl_location");
            JsonNode vehicle = location.path("vehicle");
            String type = vehicle.path("type").asText("").strip();
            if (!location.isObject() || type.isEmpty()) throw invalid();
            if (!type.equalsIgnoreCase("Snow Plow")) continue;
            Observation observation = parseObservation(location, vehicle, receivedAt);
            if (observation == null) unusable++;
            else observations.add(observation);
        }
        return new CdotSnowplowPage(List.copyOf(observations), features.size(), unusable, offset);
    }

    private static Observation parseObservation(JsonNode location, JsonNode vehicle, Instant receivedAt) {
        String id = vehicle.path("id").asText("").strip();
        JsonNode position = location.path("position");
        Double latitude = inRange(position.path("latitude"), -90, 90);
        Double longitude = inRange(position.path("longitude"), -180, 180);
        Instant observedAt = timestamp(location.path("source").path("collection_timestamp"));
        if (id.isEmpty() || id.length() > 128 || latitude == null || longitude == null || observedAt == null
            || observedAt.isAfter(receivedAt.plusSeconds(60))) return null;
        Double bearing = inRange(position.path("bearing"), 0, 360);
        return new Observation(id, longitude, latitude, inRange(position.path("speed"), 0, Double.MAX_VALUE),
            bearing != null && bearing == 360 ? null : bearing, observedAt);
    }

    static String offset(String header) {
        String value = header == null ? "" : header.strip();
        if (value.isEmpty() || value.equalsIgnoreCase("none") || value.equalsIgnoreCase("null")) return null;
        // CDOT currently serializes the continuation as a Python bytes literal.
        if (value.startsWith("b'") && value.endsWith("'")) value = value.substring(2, value.length() - 1);
        if (!value.matches("[A-Za-z0-9+/_=-]{1,2048}")) throw invalid();
        return value;
    }

    private static Double inRange(JsonNode node, double min, double max) {
        if (!node.isNumber()) return null;
        double value = node.doubleValue();
        return value >= min && value <= max ? value : null;
    }

    private static Instant timestamp(JsonNode node) {
        if (!node.isNumber() || !Double.isFinite(node.doubleValue())) return null;
        BigDecimal number = node.decimalValue();
        if (number.signum() <= 0 || number.compareTo(BigDecimal.valueOf(Instant.MAX.getEpochSecond())) > 0) return null;
        long seconds = number.longValue();
        long nanos = number.subtract(BigDecimal.valueOf(seconds)).movePointRight(9).longValue();
        return Instant.ofEpochSecond(seconds, nanos);
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("Invalid CDOT snowplow page");
    }
}
