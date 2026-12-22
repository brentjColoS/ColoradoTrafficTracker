package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

class WinterRadarControllerTest {
    private final Clock clock = mock(Clock.class);
    private final Instant now = Instant.parse("2026-12-06T00:00:15Z");

    @Test
    void onlyFetchesForMetadataAndRetainsTheActualSourceTimeThroughFailure() {
        var attempts = new ArrayList<String>();
        when(clock.instant()).thenReturn(now);
        var reader = new WinterRadarController(clock, (at, name) -> {
            attempts.add(name);
            if (attempts.size() == 1) throw new FileNotFoundException();
            if (attempts.size() > 2) throw new IOException();
            return new byte[]{42};
        });
        assertThat(reader.image("random.png").getStatusCode().value()).isEqualTo(404);
        assertThat(attempts).isEmpty();
        var frame = reader.radar().join().getBody();
        assertThat(frame.bounds()).containsExactly(-111.1325, 36.0525, -100.1675, 43.9475);
        assertThat(frame.image()).isEqualTo("n0q_202612052350.png");
        assertThat(frame.at()).isEqualTo(Instant.parse("2026-12-05T23:50:00Z"));
        assertThat(reader.radar().join().getBody()).isEqualTo(frame);
        assertThat(attempts).containsExactly("n0q_202612052355", "n0q_202612052350");
        assertThat(reader.image(frame.image()).getBody()).containsExactly(42);
        when(clock.instant()).thenReturn(now.plusSeconds(300));
        assertThat(reader.radar().join().getBody()).isEqualTo(frame);
        assertThat(attempts).hasSize(3);
        when(clock.instant()).thenReturn(now.plusSeconds(600));
        assertThat(reader.radar().join().getStatusCode().value()).isEqualTo(503);
        assertThat(reader.image(frame.image()).getStatusCode().value()).isEqualTo(404);
    }

    @Test
    void metadataAndImageCanStraddleARefreshWithoutChangingTheRequestedFrame() {
        when(clock.instant()).thenReturn(now);
        var reader = new WinterRadarController(clock, (at, name) -> new byte[]{1});
        String first = reader.radar().join().getBody().image();
        when(clock.instant()).thenReturn(now.plusSeconds(300));
        assertThat(reader.radar().join().getBody().image()).isNotEqualTo(first);
        assertThat(reader.image(first).getStatusCode().value()).isEqualTo(200);
        when(clock.instant()).thenReturn(now.plusSeconds(600));
        reader.radar().join();
        assertThat(reader.image(first).getStatusCode().value()).isEqualTo(404);
    }

    @Test
    void regionalCropKeepsCornersAndCorridorEchoesRegisteredInWebMercator() throws IOException {
        var mosaic = new BufferedImage(12200, 5400, BufferedImage.TYPE_BYTE_INDEXED);
        var cells = mosaic.getRaster();
        cells.setSample(2974, 1211, 0, 71);
        cells.setSample(5166, 1211, 0, 87);
        cells.setSample(2974, 2789, 0, 103);
        cells.setSample(5166, 2789, 0, 121);
        cells.setSample(4200, 2000, 0, 153); // 105°W, 40°N
        var png = new ByteArrayOutputStream();
        ImageIO.write(mosaic, "png", png);
        byte[] frame = WinterRadar.crop(png.toByteArray(), ".005 0 0 -.005 -126 50".getBytes());
        var rendered = ImageIO.read(new ByteArrayInputStream(frame));
        assertThat(rendered.getWidth()).isEqualTo(2193);
        assertThat(rendered.getHeight()).isEqualTo(1579);
        assertThat(rendered.getRGB(0, 0)).isEqualTo(0x865879f5);
        assertThat(rendered.getRGB(2192, 0)).isEqualTo(0xb84e9df4);
        assertThat(rendered.getRGB(0, 1578)).isEqualTo(0xdb48caed);
        assertThat(rendered.getRGB(2192, 1578)).isEqualTo(0xea9b91f8);
        assertThat(rendered.getRGB(1226, 812)).isEqualTo(0xf7f5a0d3);
        assertThat(rendered.getRGB(1226, 789)).isZero(); // Missing data stays transparent.
    }

    @Test
    void rejectsAChangedGrid() {
        assertThatThrownBy(() -> WinterRadar.crop(new byte[0], "0.05 0 0 -0.05 -126 50".getBytes()))
            .isInstanceOf(IOException.class).hasMessageContaining("grid");
    }
}
