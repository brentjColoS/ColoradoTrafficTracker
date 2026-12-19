package com.example.api_service;

import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

final class IemHttp {
    private static final HttpClient CLIENT = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(3))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();

    private IemHttp() {}

    static byte[] get(URI uri, int maxBytes) throws IOException, InterruptedException {
        return get(uri, maxBytes, Duration.ofSeconds(8));
    }

    static byte[] get(URI uri, int maxBytes, Duration timeout) throws IOException, InterruptedException {
        if (!"https".equals(uri.getScheme()) || !"mesonet.agron.iastate.edu".equals(uri.getHost())
            || uri.getPort() != -1 || uri.getUserInfo() != null) {
            throw new IllegalArgumentException("Expected the Iowa Environmental Mesonet origin");
        }
        return read(HttpRequest.newBuilder(uri).timeout(timeout).build(), maxBytes);
    }

    static byte[] read(HttpRequest request, int maxBytes) throws IOException, InterruptedException {
        var body = new ByteArrayOutputStream();
        var exchange = CLIENT.sendAsync(request, info -> {
            if (info.statusCode() == 404) throw new UncheckedIOException(new FileNotFoundException("IEM file missing"));
            if (info.statusCode() != 200) throw new UncheckedIOException(new IOException("IEM HTTP " + info.statusCode()));
            return HttpResponse.BodySubscribers.ofByteArrayConsumer(chunk -> chunk.ifPresent(bytes -> {
                if (bytes.length > maxBytes - body.size()) {
                    throw new UncheckedIOException(new IOException("IEM response exceeded size limit"));
                }
                body.writeBytes(bytes);
            }));
        });
        try {
            // JDK 21's request timeout alone does not bound a slow body after headers arrive.
            exchange.get(request.timeout().orElseThrow().toMillis(), TimeUnit.MILLISECONDS);
            return body.toByteArray();
        } catch (ExecutionException error) {
            if (error.getCause() instanceof UncheckedIOException failure) throw failure.getCause();
            if (error.getCause() instanceof IOException failure) throw failure;
            throw new IOException("IEM transfer failed", error.getCause());
        } catch (TimeoutException timeout) {
            throw new HttpTimeoutException("IEM transfer timed out");
        } finally {
            if (!exchange.isDone()) exchange.cancel(true);
        }
    }
}
