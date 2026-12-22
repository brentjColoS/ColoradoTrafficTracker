package com.example.api_service;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

record CdotRoadWeather(List<RoadsideStation> stations, Instant stationsCheckedAt,
                       List<Surface> surface, Instant pavementCheckedAt) {
    private static final Logger log = LoggerFactory.getLogger(CdotRoadWeather.class);
    private static final ObjectReader JSON = new ObjectMapper().reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    private static final int MAX_BYTES = 128 * 1024;
    private static final Duration STATION_CHECK = Duration.ofMinutes(25);
    private static final Duration UPDATE_AGE = Duration.ofMinutes(30);
    private static final Duration PAVEMENT_CHECK = Duration.ofMinutes(30);
    private static final CdotRoadWeather EMPTY = new CdotRoadWeather(List.of(), null, List.of(), null);

    record Surface(String code, double start, double end, String direction, String label, Instant at, long expiresAt) {}

    boolean covers(String code) {
        return stations.stream().anyMatch(station -> station.code().equals(code));
    }

    boolean coversBoth() {
        return covers("I25") && covers("I70");
    }

    static CdotRoadWeather read(Path file, Instant now) {
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) return EMPTY;
        try (var input = Files.newInputStream(file, LinkOption.NOFOLLOW_LINKS)) {
            byte[] bytes = input.readNBytes(MAX_BYTES + 1);
            if (bytes.length > MAX_BYTES) throw new IOException("Oversized weather snapshot");
            JsonNode snapshot = JSON.readTree(bytes);
            Instant stationTime = checked(snapshot, "stations", "stationsCheckedAt", now, STATION_CHECK);
            Instant roadTime = checked(snapshot, "surface", "pavementCheckedAt", now, PAVEMENT_CHECK);
            var stations = new LinkedHashMap<String, RoadsideStation>();
            if (stationTime != null) {
                for (JsonNode item : snapshot.get("stations")) {
                    var station = station(item, stationTime, now);
                    if (station != null) stations.merge(station.key(), station,
                        (a, b) -> a.at().isAfter(b.at()) ? a : b);
                }
            }
            var roads = new ArrayList<Surface>();
            if (roadTime != null) {
                for (JsonNode item : snapshot.get("surface")) {
                    var road = road(item, roadTime);
                    if (road == null) {
                        // A partial or malformed range set must not masquerade as a successful empty check.
                        return new CdotRoadWeather(List.copyOf(stations.values()), stationTime, List.of(), null);
                    }
                    roads.add(road);
                }
            }
            return new CdotRoadWeather(List.copyOf(stations.values()), stationTime, List.copyOf(roads), roadTime);
        } catch (IOException e) {
            log.warn("CDOT weather snapshot unreadable ({}); check the current export.", e.getClass().getSimpleName());
            return EMPTY;
        }
    }

    private static Instant checked(JsonNode root, String rows, String key, Instant now, Duration lifetime) {
        if (!root.path(rows).isArray()) return null;
        Instant time = timestamp(root.path(key), now);
        return time != null && time.plus(lifetime).isAfter(now) ? time : null;
    }

    private static RoadsideStation station(JsonNode item, Instant checked, Instant now) {
        String code = item.path("code").asText();
        Double marker = mile(code, item.path("marker"));
        Instant at = timestamp(item.path("updated"), checked);
        JsonNode point = item.path("coordinates");
        if (marker == null || at == null || !point.isArray() || point.size() != 2) return null;
        Double lon = number(point.get(0), -110, -102), lat = number(point.get(1), 37, 41);
        if (lon == null || lat == null) return null;
        long expires = Math.min(checked.plus(STATION_CHECK).toEpochMilli(), at.plus(UPDATE_AGE).toEpochMilli());
        if (expires <= now.toEpochMilli()) return null;
        Double pavement = number(item.path("temperature"), -85, 185);
        Double air = number(item.path("airF"), -80, 140);
        Double gust = number(item.path("gust"), 0, 180);
        Double wind = number(item.path("windMph"), 0, 180);
        Double visibility = number(item.path("visibilityMiles"), 0, 80);
        String surface = text(item.path("surface"), 100);
        if (pavement == null && air == null && gust == null && wind == null && visibility == null && surface == null)
            return null;
        return new RoadsideStation("CDOT-" + code + "-" + marker, code, null, List.of(lon, lat),
            pavement, gust, air, wind, visibility, surface, at, expires, "CDOT", marker);
    }

    private static Surface road(JsonNode item, Instant checked) {
        String code = item.path("code").asText(), direction = item.path("direction").asText();
        Double start = mile(code, item.path("start")), end = mile(code, item.path("end"));
        String label = text(item.path("label"), 700);
        Instant at = timestamp(item.path("updated"), checked);
        if (start == null || end == null || start >= end || label == null || at == null) return null;
        var directions = code.equals("I25") ? Set.of("shared", "NORTHBOUND", "SOUTHBOUND")
            : Set.of("shared", "EASTBOUND", "WESTBOUND");
        if (!directions.contains(direction)) return null;
        // An old report may still be present in the latest successful CDOT response.
        return new Surface(code, start, end, direction, label, at, checked.plus(PAVEMENT_CHECK).toEpochMilli());
    }

    private static Double mile(String code, JsonNode value) {
        return switch (code) {
            case "I25" -> number(value, 208, 271);
            case "I70" -> number(value, 206, 274);
            default -> null;
        };
    }

    private static Double number(JsonNode value, double low, double high) {
        if (!value.isNumber()) return null;
        double n = value.doubleValue();
        return n >= low && n <= high ? n : null;
    }

    private static Instant timestamp(JsonNode value, Instant latest) {
        if (!value.isIntegralNumber() || !value.canConvertToLong()) return null;
        long seconds = value.longValue();
        return seconds >= 1_000_000_000 && seconds <= latest.getEpochSecond() ? Instant.ofEpochSecond(seconds) : null;
    }

    private static String text(JsonNode value, int limit) {
        String text = value.textValue();
        return text != null && !text.isBlank() && text.length() <= limit && !text.contains("<")
            && !text.contains(">") && text.chars().noneMatch(Character::isISOControl) ? text : null;
    }
}
