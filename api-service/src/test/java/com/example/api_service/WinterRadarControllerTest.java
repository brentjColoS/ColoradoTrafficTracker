package com.example.api_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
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
    void radarKeepsMissingCellsTransparentAndRejectsAChangedGrid() throws IOException {
        var input = new BufferedImage(2, 421, BufferedImage.TYPE_BYTE_INDEXED);
        for (int row = 0; row < 421; row++) input.getRaster().setSample(1, row, 0, 121);
        var rendered = ImageIO.read(new ByteArrayInputStream(WinterRadar.render(input, 1790)));
        assertThat(rendered.getRGB(0, 0)).isZero();
        assertThat(rendered.getRGB(1, 420)).isEqualTo(0xea9b91f8);
        assertThatThrownBy(() -> WinterRadar.crop(new byte[0], "0.05 0 0 -0.05 -126 50".getBytes()))
            .isInstanceOf(IOException.class).hasMessageContaining("grid");
    }
}
