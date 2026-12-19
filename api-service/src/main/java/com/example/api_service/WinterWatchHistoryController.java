package com.example.api_service;

import com.example.common.WinterWatchReport;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnProperty(name = "dashboard.winter-watch-live.enabled", havingValue = "true")
final class WinterWatchHistoryController {
    private static final Logger log = LoggerFactory.getLogger(WinterWatchHistoryController.class);
    private static final TypeReference<List<WinterWatchReport>> REPORTS = new TypeReference<>() {};
    private static final History UNAVAILABLE = new History("UNAVAILABLE", List.of());
    private static final History EMPTY = new History("EMPTY", List.of());
    private static final Set<String> ROUTES = Set.of("I25", "I70");
    private static final Duration LOOKBACK = Duration.ofDays(30);
    static final int MAX_FRAMES = 96; // 73 captures at the pilot's five-minute cadence, including both ends.
    private static final int MAX_REPORTS = 8192;

    // Anchor on the requested corridor, not the last statewide poll. With no activity, inspect
    // the latest capture alone to distinguish a healthy empty feed from missing or stale data.
    private static final String QUERY = """
        with bounds as not materialized (
            select ?::timestamptz as earliest, ?::timestamptz as latest, ?::text as corridor,
                   ? * interval '1 second' as max_age
        ), activity as (
            select h.completed_at
            from winter_watch_history h, bounds b
            where h.completed_at between b.earliest and b.latest
              and h.reports <> '[]'::jsonb
              and exists (
                  select 1 from jsonb_array_elements(h.reports) p
                  where (b.corridor = 'both' or p->>'route' = b.corridor)
                    and (p->>'observedAt')::timestamptz
                        between greatest(b.earliest, h.completed_at - b.max_age) and h.completed_at)
            order by h.completed_at desc limit 1
        ), replay as (
            select coalesce((select completed_at from activity),
                       (select max(completed_at) from winter_watch_history
                        where completed_at between b.earliest and b.latest)) as ends,
                   (select greatest(b.earliest, completed_at - interval '6 hours') from activity) as starts
            from bounds b
        )
        select h.completed_at, h.latest_source_at,
               case when octet_length(h.reports::text) <= 131072 then h.reports::text end as reports
        from winter_watch_history h, replay r
        where h.completed_at between coalesce(r.starts, r.ends) and r.ends
        order by h.completed_at desc limit ?
        """;

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final Clock clock;
    private final Duration maxAge;
    private final boolean enabled;
    private final Cache<String, History> cache = Caffeine.newBuilder()
        .maximumSize(3).expireAfterWrite(Duration.ofMinutes(1)).build();

    @Autowired
    WinterWatchHistoryController(JdbcTemplate jdbc, ObjectMapper json,
        @Value("${dashboard.winter-watch-live.history-enabled:false}") boolean enabled,
        @Value("${dashboard.winter-watch-live.max-age-seconds:0}") int maxAgeSeconds) {
        this(jdbc, json, enabled, Duration.ofSeconds(maxAgeSeconds), Clock.systemUTC());
    }

    WinterWatchHistoryController(JdbcTemplate jdbc, ObjectMapper json, boolean enabled, Duration maxAge, Clock clock) {
        this.jdbc = jdbc;
        this.json = json;
        this.enabled = enabled && maxAge.isPositive();
        this.maxAge = maxAge;
        this.clock = clock;
    }

    @GetMapping("/dashboard-api/winter-watch/history")
    ResponseEntity<History> history(@RequestParam(name = "corridor", defaultValue = "both") String corridor) {
        if (!"both".equals(corridor) && !ROUTES.contains(corridor)) return ResponseEntity.badRequest().build();
        History result = enabled ? cache.get(corridor, this::read) : UNAVAILABLE;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }

    private History read(String corridor) {
        Instant now = clock.instant();
        Instant earliest = now.minus(LOOKBACK);
        Set<String> routes = "both".equals(corridor) ? ROUTES : Set.of(corridor);
        Map<String, String> aliases = new HashMap<>();
        try {
            List<Frame> frames = jdbc.query(connection -> {
                var statement = connection.prepareStatement(QUERY);
                statement.setObject(1, earliest.atOffset(ZoneOffset.UTC));
                statement.setObject(2, now.atOffset(ZoneOffset.UTC));
                statement.setString(3, corridor);
                statement.setLong(4, maxAge.toSeconds());
                statement.setInt(5, MAX_FRAMES + 1);
                statement.setQueryTimeout(4);
                return statement;
            }, (row, index) -> {
                var latest = row.getTimestamp("latest_source_at");
                return frame(row.getTimestamp("completed_at").toInstant(), latest == null ? null : latest.toInstant(),
                    row.getString("reports"), routes, earliest, aliases);
            });
            if (frames.isEmpty() || frames.size() > MAX_FRAMES
                || frames.stream().mapToInt(frame -> frame.reports().size()).sum() > MAX_REPORTS) return UNAVAILABLE;
            Frame last = frames.getFirst();
            if (last.reports().isEmpty()) return last.staleCorridors().isEmpty() ? EMPTY : UNAVAILABLE;
            return new History("AVAILABLE", List.copyOf(frames.reversed()));
        } catch (DataAccessException | IllegalStateException error) {
            log.warn("Cannot read Winter Watch history ({}); check the history migration and read access",
                error.getClass().getSimpleName());
            return UNAVAILABLE;
        }
    }

    private Frame frame(Instant captured, Instant latest, String raw, Set<String> routes, Instant earliest,
        Map<String, String> aliases) {
        if (raw == null) throw new IllegalStateException("Missing or oversized Winter Watch capture");
        List<WinterWatchReport> reports;
        try {
            reports = json.readValue(raw, REPORTS);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("Unreadable Winter Watch capture");
        }
        if (reports == null) throw new IllegalStateException("Missing Winter Watch positions");
        Instant cutoff = captured.minus(maxAge);
        if (cutoff.isBefore(earliest)) cutoff = earliest;
        var stale = new HashSet<String>();
        var positions = new ArrayList<WinterWatchReport>();
        boolean usable = false;
        for (WinterWatchReport report : reports) {
            if (report == null || report.observedAt() == null || report.id() == null
                || report.route() == null || !ROUTES.contains(report.route())) {
                throw new IllegalStateException("Invalid Winter Watch position");
            }
            if (report.observedAt().isBefore(cutoff) || report.observedAt().isAfter(captured)) {
                if (routes.contains(report.route())) stale.add(report.route());
                continue;
            }
            usable = true;
            if (!routes.contains(report.route())) continue;
            String id = aliases.computeIfAbsent(report.id(), ignored -> UUID.randomUUID().toString().replace("-", ""));
            positions.add(new WinterWatchReport(id, report.route(), report.direction(), report.longitude(),
                report.latitude(), report.speed(), report.bearing(), report.observedAt()));
        }
        if (!usable && (!reports.isEmpty() || (latest != null && (latest.isBefore(cutoff) || latest.isAfter(captured))))) {
            stale.addAll(routes);
        }
        positions.forEach(report -> stale.remove(report.route()));
        return new Frame(captured, Set.copyOf(stale), List.copyOf(positions));
    }

    record History(String status, List<Frame> frames) {}
    record Frame(Instant completedAt, Set<String> staleCorridors, List<WinterWatchReport> reports) {}
}
