package com.example.api_service;

import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

final class IemRoadWeather {
    private static final Duration MAX_AGE = Duration.ofHours(2);
    private static final DateTimeFormatter UTC_TIME = DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss")
        .withResolverStyle(ResolverStyle.STRICT);
    private static final List<String> REQUIRED = List.of("station", "obtime", "tmpf", "tfs0", "tfs0_text", "sknt", "gust", "vsby");
    // IEM CO_RWIS station metadata. The observations file contains station IDs but not coordinates.
    private static final Map<String, Site> SITES = Map.of(
        "CO010", new Site("I25", "CO 7", -104.9815, 40.0002),
        "CO037", new Site("I25", "Berthoud", -104.9805, 40.3211),
        "CO065", new Site("I70", "Genesee", -105.2943, 39.7106),
        "CO071", new Site("I70", "Floyd Hill", -105.41, 39.7209),
        "CO158", new Site("I70", "Silverthorne", -106.0261, 39.6468),
        "CO164", new Site("I70", "Georgetown", -105.7041, 39.704));

    private IemRoadWeather() {}

    private record Site(String code, String name, double longitude, double latitude) {}
    record Station(String key, String code, String name, List<Double> coordinates, Double temperature, Double gust,
                   Double airF, Double windMph, Double visibilityMiles, String surface, Instant at, long expiresAt) {}

    static URI uri(Instant now) {
        Instant bucket = Instant.ofEpochSecond(Math.floorDiv(now.getEpochSecond(), 300) * 300);
        return URI.create("https://mesonet.agron.iastate.edu/cgi-bin/request/rwis.py?network=CO_RWIS&stations="
            + SITES.keySet().stream().sorted().collect(Collectors.joining(","))
            + "&src=atmos&tz=UTC&what=txt&delim=tab&sts=" + bucket.minus(MAX_AGE) + "&ets=" + bucket.plusSeconds(300));
    }

    static List<Station> read(Instant now) throws IOException, InterruptedException {
        return parse(new String(IemHttp.get(uri(now), 128_000), StandardCharsets.UTF_8), now);
    }

    static List<Station> parse(String text, Instant now) throws IOException {
        String[] lines = text.split("\\r?\\n");
        if (lines.length == 1 && lines[0].matches("(?i)Sorry, no results found for query!?")) return List.of();
        if (lines.length == 0 || lines.length > 401) throw new IOException("Unexpected RWIS row count");
        List<String> columns = Arrays.asList(lines[0].split("\t", -1));
        if (!columns.containsAll(REQUIRED)) throw new IOException("Unexpected RWIS columns");
        var latest = new TreeMap<String, Station>();
        for (int i = 1; i < lines.length; i++) {
            String[] cells = lines[i].split("\t", -1);
            if (cells.length != columns.size()) throw new IOException("Incomplete RWIS row");
            String key = cells[columns.indexOf("station")];
            Site site = SITES.get(key);
            if (site == null) continue;
            Instant at;
            try {
                at = LocalDateTime.parse(cells[columns.indexOf("obtime")], UTC_TIME).toInstant(ZoneOffset.UTC);
            } catch (DateTimeParseException invalidTime) {
                continue;
            }
            if (at.isAfter(now) || !at.isAfter(now.minus(MAX_AGE))) continue;
            if (latest.containsKey(key) && !at.isAfter(latest.get(key).at())) continue;

            Double air = number(cells[columns.indexOf("tmpf")], -80, 140);
            Double pavement = number(cells[columns.indexOf("tfs0")], -85, 185);
            Double gust = mph(cells[columns.indexOf("gust")]);
            Double wind = mph(cells[columns.indexOf("sknt")]);
            Double visibility = number(cells[columns.indexOf("vsby")], 0, 80);
            String surface = cells[columns.indexOf("tfs0_text")].trim();
            if (!surface.matches("[A-Za-z][A-Za-z /-]{0,43}") || surface.matches("(?i)no report|error|unknown|m")) {
                surface = null;
            }
            if (air == null && pavement == null && gust == null && wind == null && visibility == null && surface == null) continue;
            latest.put(key, new Station(key, site.code(), site.name(), List.of(site.longitude(), site.latitude()),
                pavement, gust, air, wind, visibility, surface, at, at.plus(MAX_AGE).toEpochMilli()));
        }
        return List.copyOf(latest.values());
    }

    private static Double number(String raw, double min, double max) {
        try {
            double value = Double.parseDouble(raw);
            return value >= min && value <= max ? value : null;
        } catch (NumberFormatException missing) {
            return null;
        }
    }

    private static Double mph(String raw) {
        Double knots = number(raw, 0, 120);
        return knots == null ? null : Math.round(knots * 1.15078 * 10) / 10.0;
    }
}
