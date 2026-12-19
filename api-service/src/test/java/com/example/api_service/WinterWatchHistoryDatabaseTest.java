package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.api_service.WinterWatchHistoryController.Frame;
import com.example.api_service.WinterWatchHistoryController.History;
import com.example.common.WinterWatchReport;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

@EnabledIfEnvironmentVariable(named = "CTT_COUNTER_DISPOSABLE_DB_URL", matches = ".+")
class WinterWatchHistoryDatabaseTest {
    private static final Instant NOW = Instant.parse("2026-12-13T00:00:00Z");
    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules()
        .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
    private final SingleConnectionDataSource source = new SingleConnectionDataSource(
        System.getenv("CTT_COUNTER_DISPOSABLE_DB_URL"), "postgres", "", true);
    private final JdbcTemplate jdbc = new JdbcTemplate(source);

    @BeforeEach
    void isolate() {
        jdbc.execute("set search_path to pg_temp");
    }

    @AfterEach
    void disconnect() {
        source.destroy();
    }

    @Test
    void noTableNoCapturesStaleFeedAndInvalidReportsAreNotCleanEmptySnapshots() throws Exception {
        assertThat(read("both").status()).isEqualTo("UNAVAILABLE");
        createHistory();
        assertThat(read("both").status()).isEqualTo("UNAVAILABLE");
        save(NOW.minusSeconds(900), NOW.minusSeconds(1801));
        assertThat(read("I25").status()).isEqualTo("UNAVAILABLE");
        save(NOW.minusSeconds(600), NOW.minusSeconds(1501), position("I70", NOW.minusSeconds(1501)));
        assertThat(read("both").status()).isEqualTo("UNAVAILABLE");
        save(NOW.minusSeconds(300), null);
        assertThat(read("both")).isEqualTo(new History("EMPTY", List.of()));
        jdbc.update("insert into winter_watch_history values (?, null, '[{}]')", NOW.atOffset(ZoneOffset.UTC));
        assertThat(read("both").status()).isEqualTo("UNAVAILABLE");
    }

    @Test
    void takesSixHoursEndingAtLatestEligiblePositionForRequestedCorridorWithoutFillingGaps() throws Exception {
        createHistory();
        Instant end = NOW.minus(Duration.ofDays(2));
        Instant start = end.minus(Duration.ofHours(6));
        Instant quiet = start.plusSeconds(300);
        Instant stale = start.plusSeconds(600);
        Instant partial = end.minusSeconds(300);
        save(start.minusSeconds(1), start.minusSeconds(1), position("I70", start.minusSeconds(1)));
        save(start, start.minusSeconds(900), position("I70", start.minusSeconds(900)));
        save(quiet, null);
        save(stale, stale.minusSeconds(901), position("I70", stale.minusSeconds(901)));
        save(partial, partial, position("I25", partial), position("I70", partial.plusSeconds(1)));
        save(end, end, position("I70", end), position("I25", end.minusSeconds(901)));
        save(end.plusSeconds(300), end.plusSeconds(300), position("I25", end.plusSeconds(300)));
        save(end.plusSeconds(600), end.plusSeconds(601), position("I70", end.plusSeconds(601)));
        save(end.plusSeconds(900), end.minusSeconds(1), position("I70", end.minusSeconds(1)));
        save(NOW, null);
        save(NOW.plusSeconds(1), NOW, position("I70", NOW));

        History i70 = read("I70");
        assertThat(i70.status()).isEqualTo("AVAILABLE");
        assertThat(i70.frames()).extracting(Frame::completedAt).containsExactly(start, quiet, stale, partial, end);
        Frame empty = i70.frames().get(1);
        assertThat(empty.reports()).isEmpty();
        assertThat(empty.staleCorridors()).isEmpty();
        for (Frame missing : i70.frames().subList(2, 4)) {
            assertThat(missing.reports()).isEmpty();
            assertThat(missing.staleCorridors()).containsOnly("I70");
        }
        var first = i70.frames().getFirst().reports().getFirst();
        assertThat(first.id()).matches("[a-f0-9]{32}").isNotEqualTo(position("I70", start).id());
        assertThat(first.observedAt()).isEqualTo(start.minusSeconds(900));
        assertThat(i70.frames().getLast().reports()).extracting(WinterWatchReport::id).containsExactly(first.id());

        History both = read("both");
        assertThat(both.frames().getLast().completedAt()).isEqualTo(end.plusSeconds(300));
        assertThat(both.frames().getLast().reports()).extracting(WinterWatchReport::route).containsExactly("I25");
        Frame mixed = both.frames().get(both.frames().size() - 2);
        assertThat(mixed.staleCorridors()).containsOnly("I25");
        assertThat(mixed.reports().getFirst().id()).isNotEqualTo(first.id());
        assertThat(read("I25").frames()).flatExtracting(Frame::reports)
            .extracting(WinterWatchReport::route).containsExactly("I25", "I25");
    }

    @Test
    void excludesObservationsBeforeRetentionAndChecksOnlyTheLastCaptureInAQuietMonth() throws Exception {
        createHistory();
        Instant oldest = NOW.minus(Duration.ofDays(30));
        save(oldest.minusSeconds(1), oldest.minusSeconds(1), position("I70", oldest.minusSeconds(1)));
        save(oldest, oldest.minusSeconds(1), position("I70", oldest.minusSeconds(1)));
        jdbc.update("""
            insert into winter_watch_history (completed_at, reports)
            select capture, '[]'::jsonb from generate_series(?::timestamptz, ?::timestamptz, interval '5 minutes') capture
            """, NOW.minus(Duration.ofDays(1)).atOffset(ZoneOffset.UTC), NOW.atOffset(ZoneOffset.UTC));
        assertThat(read("both")).isEqualTo(new History("EMPTY", List.of()));
    }

    private void createHistory() {
        jdbc.execute("""
            create temporary table winter_watch_history (
                completed_at timestamptz primary key, latest_source_at timestamptz,
                reports jsonb not null check (jsonb_typeof(reports) = 'array'))
            """);
    }

    private void save(Instant captured, Instant latest, WinterWatchReport... reports) throws Exception {
        jdbc.update("insert into winter_watch_history values (?, ?, ?::jsonb)", captured.atOffset(ZoneOffset.UTC),
            latest == null ? null : latest.atOffset(ZoneOffset.UTC), json.writeValueAsString(List.of(reports)));
    }

    private WinterWatchReport position(String route, Instant observed) {
        return new WinterWatchReport(route.repeat(10), route, "UNKNOWN", -105.72, 39.72, 0.0, null, observed);
    }

    private History read(String corridor) {
        return new WinterWatchHistoryController(jdbc, json, true, Duration.ofMinutes(15),
            Clock.fixed(NOW, ZoneOffset.UTC)).history(corridor).getBody();
    }
}
