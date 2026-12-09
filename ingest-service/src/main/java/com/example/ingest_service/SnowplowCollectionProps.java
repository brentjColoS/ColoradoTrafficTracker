package com.example.ingest_service;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "traffic.cdot-snowplows")
record SnowplowCollectionProps(boolean enabled, int pollSeconds, int pageSize, int maxPages, int dailyRequestBudget) {
    SnowplowCollectionProps {
        if (enabled && (pollSeconds < 60 || pageSize < 1 || pageSize > 2500 || maxPages < 1 || maxPages > 6
                || dailyRequestBudget < Math.ceilDiv(86_400, pollSeconds) * maxPages)) {
            throw new IllegalArgumentException("Configure a snowplow poll interval and a daily budget for every permitted page");
        }
    }
}
