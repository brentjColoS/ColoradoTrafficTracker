package com.example.ingest_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.reactive.function.client.ClientResponse;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

class CdotSnowplowClientTest {
    private static final Instant NOW = Instant.parse("2026-12-08T19:00:00Z");
    private final List<String> queries = new ArrayList<>();

    @Test
    void unwrapsProviderCursorAndKeepsNewestObservationAcrossPages() {
        var client = client(page("b'a+b/=='", plow("a", NOW.getEpochSecond() - 1)),
            page("None", plow("a", NOW.getEpochSecond())));

        var result = client.fetch("test-key", 1, 2, NOW);

        assertThat(queries).hasSize(2);
        assertThat(queries.getLast()).contains("offset=a%2Bb%2F%3D%3D");
        assertThat(result.observations()).singleElement().satisfies(row -> {
            assertThat(row.observedAt()).isEqualTo(NOW.plusMillis(125));
            assertThat(row.speed()).isZero();
            assertThat(row.bearing()).isNull();
        });
    }

    @Test
    void rejectsPartialAndCyclicReadsWithoutReturningFirstPage() {
        assertThatThrownBy(() -> client(page("cursor", plow("a", NOW.getEpochSecond())),
            ClientResponse.create(HttpStatus.INTERNAL_SERVER_ERROR).build()).fetch("test-key", 1, 2, NOW))
            .isInstanceOf(CdotSnowplowClient.ReadFailure.class).hasMessage("HTTP_500");
        assertThatThrownBy(() -> client(page("cursor", plow("a", NOW.getEpochSecond())),
            page("cursor", plow("b", NOW.getEpochSecond()))).fetch("test-key", 1, 3, NOW))
            .hasMessage("REPEATED_CURSOR");
        assertThatThrownBy(() -> client(page("cursor", plow("a", NOW.getEpochSecond())))
            .fetch("test-key", 1, 1, NOW)).hasMessage("PAGE_BUDGET_REACHED");
    }

    @Test
    void distinguishesAnEmptyFeedFromAnInvalidOrEmptyNonterminalPage() throws Exception {
        assertThat(client(page("None", "")).fetch("test-key", 3, 1, NOW).observations()).isEmpty();
        assertThatThrownBy(() -> client(page("cursor", "")).fetch("test-key", 3, 1, NOW)).hasMessage("INVALID_PAGE");
        String payload = "{\"features\":[" + plow("future", NOW.getEpochSecond() + 61) + ","
            + "{\"avl_location\":{\"vehicle\":{\"type\":\"Loader\"}}}]}";
        var parsed = CdotSnowplowPage.parse(new ObjectMapper().readTree(payload), "None", 2, NOW);
        assertThat(parsed.observations()).isEmpty();
        assertThat(parsed.unusablePlows()).isEqualTo(1);
    }

    private CdotSnowplowClient client(ClientResponse... responses) {
        var queue = new ArrayDeque<>(List.of(responses));
        return new CdotSnowplowClient(WebClient.builder().baseUrl("http://cdot.invalid").exchangeFunction(request -> {
            queries.add(request.url().getRawQuery());
            return Mono.just(queue.remove());
        }).build());
    }

    private static ClientResponse page(String next, String features) {
        return ClientResponse.create(HttpStatus.OK).header("Content-Type", "application/json")
            .header("Next-Offset", next).header("Page-Size", features.isEmpty() ? "0" : "1")
            .body("{\"features\":[" + features + "]}").build();
    }

    private static String plow(String id, long seconds) {
        return """
            {"avl_location":{"vehicle":{"id":"%s","type":"Snow Plow"},
            "position":{"latitude":40,"longitude":-105,"speed":0,"bearing":null},
            "source":{"collection_timestamp":%d.125},"current_status":{"state":"Active"}}}
            """.formatted(id, seconds);
    }
}
