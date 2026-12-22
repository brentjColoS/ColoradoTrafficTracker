package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class CdotRoadWeatherTest {
    private static final long CHECK = 1_800_000_000;
    private static final Instant NOW = Instant.ofEpochSecond(CHECK);
    private static final String STATION = """
        {"code":"I70","marker":216.599,"coordinates":[-105.91,39.65],"updated":1799999400,
         "temperature":24,"gust":0,"airF":null,"windMph":12,"visibilityMiles":2,"surface":null}
        """;
    private static final String REPORT = """
        {"code":"I25","start":208,"end":271,"direction":"NORTHBOUND","label":"High wind, Dry","updated":1799990000}
        """;
    @TempDir Path directory;

    private CdotRoadWeather read(String stations, String surface, long age) throws IOException {
        String data = """
            {"stationsCheckedAt":%d,"stations":[%s],"pavementCheckedAt":%d,"surface":[%s]}
            """.formatted(CHECK, stations, CHECK, surface);
        return CdotRoadWeather.read(Files.writeString(directory.resolve("current.json"), data), NOW.plusSeconds(age));
    }

    @Test
    void preservesReportedValuesAndUsesTheLatestUpdateAtEachMilepost() throws IOException {
        String older = STATION.replace("1799999400", "1799999399").replace("24,", "11,");
        String newer = STATION.replace("1799999400", "1800000000").replace("216.599", "274");
        var local = read(String.join(",", older, STATION, older, newer), REPORT, 0);
        assertThat(local.stationsCheckedAt()).isEqualTo(NOW);
        assertThat(local.stations()).containsExactly(
            new RoadsideStation("CDOT-I70-216.599", "I70", null, List.of(-105.91, 39.65), 24., 0., null,
                12., 2., null, NOW.minusSeconds(600), NOW.plusSeconds(1200).toEpochMilli(), "CDOT", 216.599),
            new RoadsideStation("CDOT-I70-274.0", "I70", null, List.of(-105.91, 39.65), 24., 0., null,
                12., 2., null, NOW, NOW.plusSeconds(1500).toEpochMilli(), "CDOT", 274.));
        assertThat(local.pavementCheckedAt()).isEqualTo(NOW);
        assertThat(local.surface()).containsExactly(new CdotRoadWeather.Surface("I25", 208, 271,
            "NORTHBOUND", "High wind, Dry", NOW.minusSeconds(10_000), NOW.plusSeconds(1800).toEpochMilli()));
    }

    @Test
    void expiresEachClockIndependentlyAndNeverTreatsAFutureCheckAsCurrent() throws IOException {
        String fresh = STATION.replace("1799999400", "1800000000");
        assertThat(read(STATION, REPORT, 1199).stations()).hasSize(1);
        assertThat(read(STATION, REPORT, 1200).stations()).isEmpty();
        assertThat(read(fresh, REPORT, 1499).stations()).hasSize(1);
        var local = read(fresh, REPORT, 1500);
        assertThat(local.stationsCheckedAt()).isNull();
        assertThat(local.stations()).isEmpty();
        assertThat(local.surface()).hasSize(1);
        assertThat(read(fresh, REPORT, 1799).surface()).hasSize(1);
        for (long age : List.of(1800L, -1L)) {
            local = read(fresh, REPORT, age);
            assertThat(local.pavementCheckedAt()).isNull();
            assertThat(local.surface()).isEmpty();
            assertThat(local.stations()).isEmpty();
        }
    }

    @Test
    void rejectsBadSitesWithoutSuppressingValidCorridorReports() throws IOException {
        String unusable = String.join(",", STATION.replace("216.599", "205.999"), STATION.replace("216.599", "275"),
            STATION.replace("I70", "I80"), STATION.replace("1799999400", "1800000001"),
            STATION.replace("39.65", "42"), STATION.replace("-105.91", "0"),
            STATION.replace("[-105.91,39.65]", "null"), STATION.replace("1799999400", "null"),
            STATION.replace("24,", "-9999,").replace("\"gust\":0", "\"gust\":-1")
                .replace("\"windMph\":12", "\"windMph\":181").replace("\"visibilityMiles\":2", "\"visibilityMiles\":\"2\""));
        var local = read(unusable, REPORT, 1);
        assertThat(local.stations()).isEmpty();
        assertThat(local.surface()).hasSize(1);
    }

    @Test
    void distinguishesAnEmptyCheckFromAnUnusableSetOfPavementReports() throws IOException {
        var empty = read(STATION, "", 0);
        assertThat(empty.pavementCheckedAt()).isEqualTo(NOW);
        assertThat(empty.surface()).isEmpty();
        for (String bad : List.of(REPORT.replace("208", "207.99"), REPORT.replace("271", "271.01"),
                REPORT.replace("208", "271"), REPORT.replace("NORTHBOUND", "WESTBOUND"),
                REPORT.replace("High wind, Dry", "<script>"), REPORT.replace("1799990000", "1800000001"))) {
            var local = read(STATION, REPORT + "," + bad, 0);
            assertThat(local.pavementCheckedAt()).isNull();
            assertThat(local.surface()).isEmpty();
            assertThat(local.stations()).hasSize(1);
        }
    }

    @Test
    void malformedOrOversizedFilesCannotSupplyEvenAPlausibleReading() throws IOException {
        var valid = read(STATION, REPORT, 0);
        assertThat(valid.stations()).hasSize(1);
        Path file = directory.resolve("current.json");
        String contents = Files.readString(file);
        for (String bad : List.of("", "null", "{", contents + "{}", contents + " ".repeat(128 * 1024))) {
            var result = CdotRoadWeather.read(Files.writeString(file, bad), NOW);
            assertThat(result.stations()).isEmpty();
            assertThat(result.surface()).isEmpty();
        }
    }
}
