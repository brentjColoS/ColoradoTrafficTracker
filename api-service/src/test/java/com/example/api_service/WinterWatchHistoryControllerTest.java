package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.example.api_service.WinterWatchHistoryController.Frame;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Duration;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.PermissionDeniedDataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.PreparedStatementCreator;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class WinterWatchHistoryControllerTest {
    private static final String PATH = "/dashboard-api/winter-watch/history";
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final WinterWatchHistoryController controller = reader(true);

    @Test
    void disabledByDefaultAndRejectsInvalidCorridorsBeforeReading() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(reader(false)).build();
        mvc.perform(get(PATH)).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UNAVAILABLE"))
            .andExpect(jsonPath("$.frames").isEmpty()).andExpect(header().string("Cache-Control", "no-store"));
        mvc.perform(get(PATH).param("corridor", "I80")).andExpect(status().isBadRequest());
        var unconfigured = new WinterWatchHistoryController(jdbc, new ObjectMapper(), true, 0);
        assertThat(unconfigured.history("I70").getBody().status()).isEqualTo("UNAVAILABLE");
        verifyNoInteractions(jdbc);
    }

    @Test
    void missingPermissionsAndOutagesDoNotImplyAQuietDay() {
        doThrow(new PermissionDeniedDataAccessException("denied", null))
            .doThrow(new DataAccessResourceFailureException("offline"))
            .when(jdbc).query(any(PreparedStatementCreator.class), any(RowMapper.class));
        for (String corridor : List.of("I25", "I70")) {
            var result = controller.history(corridor).getBody();
            assertThat(result.status()).isEqualTo("UNAVAILABLE");
            assertThat(result.frames()).isEmpty();
        }
    }

    @Test
    void reusesRecentReadsPerCorridorAndNeverReturnsATruncatedWindow() throws Exception {
        var empty = new Frame(Clock.systemUTC().instant(), Set.of(), List.of());
        doReturn(List.of(empty))
            .doReturn(Collections.nCopies(WinterWatchHistoryController.MAX_FRAMES + 1, empty))
            .when(jdbc).query(any(PreparedStatementCreator.class), any(RowMapper.class));
        var mvc = MockMvcBuilders.standaloneSetup(controller).build();
        mvc.perform(get(PATH)).andExpect(jsonPath("$.status").value("EMPTY"));
        mvc.perform(get(PATH).param("corridor", "both")).andExpect(jsonPath("$.status").value("EMPTY"));
        mvc.perform(get(PATH).param("corridor", "I70")).andExpect(jsonPath("$.status").value("UNAVAILABLE"))
            .andExpect(jsonPath("$.frames").isEmpty());
        verify(jdbc, times(2)).query(any(PreparedStatementCreator.class), any(RowMapper.class));
    }

    private WinterWatchHistoryController reader(boolean enabled) {
        return new WinterWatchHistoryController(jdbc, new ObjectMapper(), enabled, Duration.ofMinutes(15), Clock.systemUTC());
    }
}
