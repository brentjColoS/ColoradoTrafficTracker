package com.example.ingest_service;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Mono;

@Component
@ConditionalOnProperty(name = "traffic.cdot-snowplows.enabled", havingValue = "true")
final class CdotSnowplowClient {
    private static final Duration PAGE_TIMEOUT = Duration.ofSeconds(10);
    private final WebClient http;

    CdotSnowplowClient(@Qualifier("cdotSignWebClient") WebClient http) {
        this.http = http.mutate().codecs(config -> config.defaultCodecs().maxInMemorySize(10_000_000)).build();
    }

    CompleteFeed fetch(String key, int pageSize, int maxPages, Instant startedAt) {
        Map<String, CdotSnowplowPage.Observation> unique = new LinkedHashMap<>();
        Set<String> seenOffsets = new HashSet<>();
        String offset = null;
        int rejected = 0;
        for (int pages = 1; pages <= maxPages; pages++) {
            CdotSnowplowPage page = fetchPage(key, pageSize, offset, startedAt);
            for (var observation : page.observations()) {
                unique.merge(observation.id(), observation, (old, next) ->
                    next.observedAt().isAfter(old.observedAt()) ? next : old);
            }
            rejected += page.unusablePlows();
            offset = page.nextOffset();
            if (offset == null) return new CompleteFeed(List.copyOf(unique.values()), rejected);
            if (!seenOffsets.add(offset)) throw new ReadFailure("REPEATED_CURSOR");
        }
        throw new ReadFailure("PAGE_BUDGET_REACHED");
    }

    private CdotSnowplowPage fetchPage(String key, int pageSize, String offset, Instant startedAt) {
        CdotSnowplowPage page = http.get().uri(builder -> {
            builder.path("/api/v1/snowPlows").queryParam("apiKey", "{key}").queryParam("limit", pageSize);
            return offset == null ? builder.build(key) : builder.queryParam("offset", "{offset}").build(key, offset);
        }).exchangeToMono(response -> {
            if (!response.statusCode().is2xxSuccessful()) {
                return Mono.error(new ReadFailure("HTTP_" + response.statusCode().value()));
            }
            String next = response.headers().asHttpHeaders().getFirst("Next-Offset");
            String count = response.headers().asHttpHeaders().getFirst("Page-Size");
            return response.bodyToMono(JsonNode.class).map(body -> {
                var parsed = CdotSnowplowPage.parse(body, next, pageSize, startedAt);
                if ((count != null && !count.equals(Integer.toString(parsed.records())))
                    || (next == null && parsed.records() == pageSize)) throw new ReadFailure("INCOMPLETE_PAGE");
                return parsed;
            });
        }).timeout(PAGE_TIMEOUT).onErrorMap(error -> error instanceof ReadFailure ? error
            : new ReadFailure(error instanceof IllegalArgumentException ? "INVALID_PAGE" : "RESPONSE_UNAVAILABLE"))
            .block();
        if (page == null) throw new ReadFailure("EMPTY_RESPONSE");
        return page;
    }

    record CompleteFeed(List<CdotSnowplowPage.Observation> observations, int unusablePlows) {}

    static final class ReadFailure extends RuntimeException {
        ReadFailure(String reason) { super(reason); }
    }
}
