package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpServer;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class IemHttpTest {
    private HttpServer server;
    private URI origin;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.start();
        origin = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void restrictsTheOriginAndDoesNotFollowRedirects() {
        for (String url : new String[]{"http://mesonet.agron.iastate.edu", "https://example.org",
            "https://mesonet.agron.iastate.edu:6000", "https://name@mesonet.agron.iastate.edu"}) {
            assertThatThrownBy(() -> IemHttp.get(URI.create(url), 20)).isInstanceOf(IllegalArgumentException.class);
        }
        server.createContext("/", exchange -> {
            try (exchange) {
                exchange.getResponseHeaders().set("Location", origin.resolve("missing").toString());
                exchange.sendResponseHeaders(302, -1);
            }
        });
        server.createContext("/missing", exchange -> {
            try (exchange) {
                exchange.sendResponseHeaders(404, -1);
            }
        });
        assertThatThrownBy(() -> IemHttp.read(request("/"), 20)).isInstanceOf(IOException.class)
            .hasMessageContaining("302");
        assertThatThrownBy(() -> IemHttp.read(request("/missing"), 20)).isInstanceOf(FileNotFoundException.class);
    }

    @Test
    void acceptsOnlyTheIdenticalRadarObjectOnTheIemMirror() {
        String primary = "https://mesonet.agron.iastate.edu";
        String mirror = "https://iem.weather.im";
        String base = "/archive/data/2026/12/19/GIS/uscomp/n0q_202612192225";
        for (String file : new String[]{base + ".wld", base + ".png"}) {
            URI from = URI.create(primary + file);
            URI to = URI.create(mirror + file);
            assertThat(IemHttp.radarMirror(from, to.toString())).isEqualTo(to);
            assertThat(IemHttp.radarMirror(to, to.toString())).isNull();
            for (String other : new String[]{"", mirror + file + "?new=1", "http://iem.weather.im" + file,
                mirror + ".example.org" + file, mirror + file.replace("2225", "2220"), mirror + ":443" + file}) {
                assertThat(IemHttp.radarMirror(from, other)).isNull();
            }
        }
        for (String path : new String[]{"/cgi-bin/request/rwis.py", base + ".txt", "/archive/data/other.png"}) {
            assertThat(IemHttp.radarMirror(URI.create(primary + path), mirror + path)).isNull();
        }
    }

    @Test
    void boundsChunkedBodiesEvenWithoutContentLength() throws Exception {
        byte[] payload = new byte[]{1, 2, 3, 4};
        server.createContext("/", exchange -> {
            try (exchange) {
                exchange.sendResponseHeaders(200, 0);
                exchange.getResponseBody().write(payload);
            }
        });
        assertThat(IemHttp.read(request("/"), 4)).isEqualTo(payload);
        assertThatThrownBy(() -> IemHttp.read(request("/"), 3)).isInstanceOf(IOException.class);
    }

    @Test
    void stopsWaitingEvenWhenOnlyHeadersArrive() {
        var release = new CountDownLatch(1);
        server.createContext("/", exchange -> {
            try (exchange) {
                exchange.sendResponseHeaders(200, 0);
                release.await(3, TimeUnit.SECONDS);
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
            }
        });
        try {
            var req = HttpRequest.newBuilder(origin).timeout(Duration.ofMillis(500)).build();
            assertThatThrownBy(() -> IemHttp.read(req, 50)).isInstanceOf(HttpTimeoutException.class);
        } finally {
            release.countDown();
        }
    }

    private HttpRequest request(String path) {
        return HttpRequest.newBuilder(origin.resolve(path)).timeout(Duration.ofSeconds(5)).build();
    }
}
