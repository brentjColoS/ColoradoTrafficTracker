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
        long started = System.nanoTime();
        try {
            return read(HttpRequest.newBuilder(uri).timeout(timeout).build(), maxBytes);
        } catch (ArchiveMove move) {
            Duration remaining = timeout.minusNanos(System.nanoTime() - started);
            if (remaining.toMillis() < 1) throw new HttpTimeoutException("IEM transfer timed out");
            return read(HttpRequest.newBuilder(move.target).timeout(remaining).build(), maxBytes);
        }
    }

    // Some IEM edges send archive reads to a mirror. Never forward a request to a server-supplied URL.
    static URI radarMirror(URI original, String location) {
        String path = original.getRawPath();
        if (path == null || !path.matches("/archive/data/[0-9]{4}/[0-9]{2}/[0-9]{2}/GIS/uscomp/n0q_[0-9]{12}\\.(wld|png)")
            || !original.toString().equals("https://mesonet.agron.iastate.edu" + path)) return null;
        URI expected = URI.create("https://iem.weather.im" + path);
        return expected.toString().equals(location) ? expected : null;
    }

    private static final class ArchiveMove extends IOException {
        private final URI target;

        ArchiveMove(URI target) {
            this.target = target;
        }
    }

    static byte[] read(HttpRequest request, int maxBytes) throws IOException, InterruptedException {
        var body = new ByteArrayOutputStream();
        var exchange = CLIENT.sendAsync(request, info -> {
            if (info.statusCode() == 302) {
                URI mirror = radarMirror(request.uri(), info.headers().firstValue("Location").orElse(""));
                if (mirror != null) throw new UncheckedIOException(new ArchiveMove(mirror));
            }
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
