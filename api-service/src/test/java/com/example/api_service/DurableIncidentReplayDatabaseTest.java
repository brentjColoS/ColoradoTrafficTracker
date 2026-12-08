package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

@EnabledIfEnvironmentVariable(named = "CTT_COUNTER_DISPOSABLE_DB_URL", matches = ".+")
class DurableIncidentReplayDatabaseTest {
    private static final String EL_RANCHO_CLOSED = """
        {"geometry":{"type":"Point","coordinates":[-105.34,39.70]},
          "properties":{"sourceType":"Spun Out / Slide Off","normalizedCategory":"traffic",
            "description":"Road closed expect delays due to a stalled vehicle.",
            "sourceStartedAt":"2026-12-05T17:57:43-07:00",
            "laneImpacts":[{"direction":"east","laneCount":3,
              "closedLaneTypes":["left lane","center lane","right lane"]}]}}
        """;
    private static final String EL_RANCHO_CLEARED = """
        {"geometry":{"type":"Point","coordinates":[-105.34,39.70]},
          "properties":{"sourceType":"Spun Out / Slide Off","normalizedCategory":"traffic",
            "description":"The roadway is reopened to traffic.",
            "sourceStartedAt":"2026-12-05T17:57:43-07:00",
            "sourceEndedAt":"2026-12-05T20:15:57-07:00"}}
        """;

    @Test
    void dec5ReturnsTheVersionActuallyObservedBeforeAndAfterTheReopening() {
        var source = new SingleConnectionDataSource(System.getenv("CTT_COUNTER_DISPOSABLE_DB_URL"), "postgres", "", true);
        try {
            var jdbc = new JdbcTemplate(source);
            jdbc.setQueryTimeout(10);
            var named = new NamedParameterJdbcTemplate(jdbc);
            createTables(jdbc);
            transition(jdbc, "18:10:47", "active", true, EL_RANCHO_CLOSED);
            transition(jdbc, "20:18:40", "cleared", true, EL_RANCHO_CLEARED);
            transition(jdbc, "20:34:40", "cleared", false, EL_RANCHO_CLEARED);

            assertThat(replay(named, "18:10:46")).isEmpty();
            var during = replay(named, "18:22:00").getFirst();
            assertThat(during).containsEntry("active", true).containsEntry("normalizedstatus", "active")
                .containsEntry("traveldirection", "E").containsEntry("closestmilemarker", 251.0)
                .containsEntry("incidentdescription", "Road closed expect delays due to a stalled vehicle.")
                .containsEntry("sourceendedat", null);
            assertThat(during.get("geometryjson").toString()).contains("Point", "-105.34");
            assertThat(((java.sql.Timestamp) during.get("lastseenat")).toInstant())
                .isEqualTo("2026-12-06T01:10:47Z");
            var row = mock(CurrentIncidentProjection.class);
            when(row.getProvider()).thenReturn("cdot");
            when(row.getCorridor()).thenReturn("I70");
            when(row.getNormalizedStatus()).thenReturn((String) during.get("normalizedstatus"));
            when(row.getActive()).thenReturn((Boolean) during.get("active"));
            when(row.getTravelDirection()).thenReturn((String) during.get("traveldirection"));
            when(row.getIncidentDescription()).thenReturn((String) during.get("incidentdescription"));
            when(row.getRawEventJson()).thenReturn((String) during.get("raweventjson"));
            assertThat(new CurrentMapIncident(row, new ObjectMapper()).getClosedDirections()).containsExactly("E");

            // A provider's end timestamp cannot clear the replay before we received it.
            assertThat(replay(named, "20:17:00").getFirst()).containsEntry("active", true);
            assertThat(replay(named, "20:18:40").getFirst()).containsEntry("active", false)
                .containsEntry("normalizedstatus", "cleared")
                .containsEntry("incidentdescription", "The roadway is reopened to traffic.");
            assertThat(replay(named, "20:36:00").getFirst())
                .containsEntry("corridoractive", false).containsEntry("eventactive", false);

            // A later match revision must not relabel the afternoon incident.
            assertThat(replay(named, "18:22:00").getFirst()).containsEntry("closestmilemarker", 251.0);
            assertThat(replay(named, "20:25:00").getFirst()).containsEntry("closestmilemarker", 251.5);
        } finally {
            source.destroy();
        }
    }

    private static List<Map<String, Object>> replay(NamedParameterJdbcTemplate jdbc, String time) {
        var until = OffsetDateTime.parse("2026-12-05T" + time + "-07:00");
        return jdbc.queryForList(CurrentIncidentRepository.DURABLE_TIMELINE_SELECT,
            Map.of("corridor", "I70", "since", until.minusHours(6), "until", until, "limit", 1000));
    }

    private static void transition(JdbcTemplate jdbc, String time, String status, boolean active, String payload) {
        var at = OffsetDateTime.parse("2026-12-05T" + time + "-07:00");
        jdbc.update("""
            insert into traffic_incident_event_transition(event_id,occurred_at,active,source_status,
              normalized_status,source_updated_at,raw_event_json) values (1,?,?,?, ?,?,?)
            """, at, active, status, status, at, payload);
    }

    private static void createTables(JdbcTemplate jdbc) {
        jdbc.execute("""
            set time zone 'America/Denver';
            create temporary table corridor_ref(code text, start_mile_marker float8, end_mile_marker float8);
            insert into corridor_ref values ('I70', 206, 274);
            create temporary table traffic_incident_event(
              id bigint, provider text, product text, provider_event_id text, first_seen_at timestamptz,
              active boolean, normalized_status text, raw_event_json text);
            insert into traffic_incident_event values
              (1,'cdot','incidents-and-planned-events','OpenTMS-Incident36781867051',
               '2026-12-05T18:10:47-07:00',false,'cleared','{"properties":{"description":"Latest payload"}}');
            create temporary table traffic_incident_event_corridor(
              event_id bigint,corridor text,first_matched_at timestamptz,last_matched_at timestamptz);
            insert into traffic_incident_event_corridor values
              (1,'I70','2026-12-05T18:10:47-07:00','2026-12-05T20:18:40-07:00');
            create temporary table traffic_incident_event_transition(
              id bigserial,event_id bigint,occurred_at timestamptz,active boolean,source_status text,
              normalized_status text,source_updated_at timestamptz,raw_event_json text);
            create temporary table traffic_incident_event_corridor_transition(
              id bigserial,event_id bigint,corridor text,occurred_at timestamptz,active boolean,
              road_number text,travel_direction text,closest_mile_marker float8,mile_marker_method text,
              mile_marker_confidence float8,distance_to_corridor_meters float8,location_label text,
              centroid_lat float8,centroid_lon float8);
            insert into traffic_incident_event_corridor_transition select
              row_number() over (),1,'I70',time,active,'I-70','E',marker,'exact',1,0,'El Rancho',39.70,-105.34
            from (values ('2026-12-05T18:10:47-07:00'::timestamptz,true,251.0),
                         ('2026-12-05T20:20:00-07:00'::timestamptz,true,251.5),
                         ('2026-12-05T20:34:40-07:00'::timestamptz,false,251.5)) revisions(time,active,marker);
            """);
    }
}
