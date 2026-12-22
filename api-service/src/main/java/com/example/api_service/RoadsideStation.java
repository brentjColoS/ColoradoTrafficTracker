package com.example.api_service;

import java.time.Instant;
import java.util.List;

record RoadsideStation(String key, String code, String name, List<Double> coordinates, Double temperature, Double gust,
                       Double airF, Double windMph, Double visibilityMiles, String surface, Instant at, long expiresAt,
                       String source, Double marker) {}
