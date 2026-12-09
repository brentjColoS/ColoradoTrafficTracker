package com.example.common;

import java.time.Instant;

public record WinterWatchReport(String id, String route, String direction, double longitude, double latitude,
    Double speed, Double bearing, Instant observedAt) {}
