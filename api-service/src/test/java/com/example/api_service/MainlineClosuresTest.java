package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;

class MainlineClosuresTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    @Test
    void directionComesFromTheFullyClosedLaneGroupNotTheIncidentType() throws Exception {
        var lanes = JSON.readTree("""
            [{"direction":"east","laneCount":3,"closedLaneTypes":["left lane","center lane","right lane"]},
             {"direction":"west","laneCount":2,"closedLaneTypes":[]}]
            """);
        assertThat(MainlineClosures.directions("I70", "E", "Spun Out / Slide Off", "", lanes))
            .containsExactly("E");
    }

    @Test
    void rampsShouldersPartialClosuresAndContingenciesAreNotARoadClosure() throws Exception {
        for (String labels : List.of(
                "\"right exit ramp\",\"left shoulder\",\"right shoulder\"",
                "\"right lane\",\"left shoulder\",\"right shoulder\"",
                "\"right lane\",\"right lane\",\"right lane\"")) {
            var lanes = JSON.readTree("""
                [{"direction":"east","laneCount":3,"closedLaneTypes":[%s]}]
                """.formatted(labels));
            assertThat(MainlineClosures.directions("I70", "E", "Truck Ramp Blocked",
                "Use alternate routes if the road is closed.", lanes)).isEmpty();
        }
        var partial = JSON.readTree("""
            [{"direction":"east","laneCount":3,"closedLaneTypes":["right lane"]}]
            """);
        assertThat(MainlineClosures.directions("I70", "E", "Safety Closure",
            "Road closed expect delays.", partial)).isEmpty();
    }

    @Test
    void explicitClosuresNeverInventADirection() {
        var noLanes = JSON.createArrayNode();
        assertThat(MainlineClosures.directions("I70", "W", "Safety Closure", "", noLanes)).containsExactly("W");
        assertThat(MainlineClosures.directions("I70", null, "", "Road closed due to a stalled vehicle.", noLanes))
            .containsExactly("UNKNOWN");
        assertThat(MainlineClosures.directions("I70", "E", "",
            "Road closed to high-profile vehicles.", noLanes)).isEmpty();
    }
}
