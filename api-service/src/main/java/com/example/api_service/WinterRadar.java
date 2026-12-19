package com.example.api_service;

import java.awt.Rectangle;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;

/** Decode only the regional crop into a pixel buffer. Never cache the national mosaic. */
final class WinterRadar {
    static final List<Double> BOUNDS = List.of(-107.35, 38.95, -103.95, 41.05);
    private static final double[] GRID = {.005, 0, 0, -.005, -126, 50};
    private static final double[] LEVELS = {-8, -3, 3, 11, 19, 28, 44};
    private static final int[] COLORS = {0x006075ea, 0x356075ea, 0x865879f5, 0xb84e9df4, 0xdb48caed, 0xea9b91f8, 0xf7f5a0d3};

    private WinterRadar() {}

    static byte[] crop(byte[] png, byte[] worldFile) throws IOException {
        // Reject changes to the verified N0Q registration rather than displacing the overlay.
        String[] fields = new String(worldFile, StandardCharsets.US_ASCII).trim().split("\\s+");
        try {
            if (fields.length != GRID.length ||
                    !Arrays.equals(GRID, Arrays.stream(fields).mapToDouble(Double::parseDouble).toArray())) {
                throw new IOException("Unexpected radar grid");
            }
        } catch (NumberFormatException failure) {
            throw new IOException("Invalid radar grid", failure);
        }
        if (png.length < 33) throw new IOException("Truncated radar file");
        var reader = ImageIO.getImageReadersByFormatName("png").next();
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(png))) {
            reader.setInput(input, true, true);
            if (reader.getWidth(0) != 12200 || reader.getHeight(0) != 5400 ||
                    png[24] != 8 || png[25] != 3 || png[28] != 0) {
                throw new IOException("Unexpected radar format");
            }
            var parameters = reader.getDefaultReadParam();
            // World file origin is the center of the top-left pixel.
            int left = (int) Math.round((BOUNDS.get(0) - GRID[4]) / GRID[0] + .5);
            int top = (int) Math.floor((BOUNDS.get(3) - GRID[5]) / GRID[3] + .5);
            parameters.setSourceRegion(new Rectangle(left, top, 680, 421));
            return render(reader.read(0, parameters), top);
        } finally {
            reader.dispose();
        }
    }

    static byte[] render(BufferedImage indexed, int top) throws IOException {
        int[] palette = new int[256];
        for (int index = 1; index < palette.length; index++) {
            // N0Q palette index 0 is missing, 1 is -32 dBZ, with half-dBZ increments.
            double dbz = (index - 1) * .5 - 32;
            int hi = 0;
            while (hi < LEVELS.length && dbz > LEVELS[hi]) hi++;
            if (hi == 0 || hi == LEVELS.length) {
                palette[index] = COLORS[hi == 0 ? 0 : hi - 1];
            } else {
                double fraction = (dbz - LEVELS[hi - 1]) / (LEVELS[hi] - LEVELS[hi - 1]);
                for (int shift = 0; shift < 32; shift += 8) {
                    int a = COLORS[hi - 1] >>> shift & 255;
                    int b = COLORS[hi] >>> shift & 255;
                    palette[index] |= (int) Math.round(a + (b - a) * fraction) << shift;
                }
            }
        }
        var frame = new BufferedImage(indexed.getWidth(), indexed.getHeight(), BufferedImage.TYPE_INT_ARGB);
        double north = mercator(BOUNDS.get(3)), south = mercator(BOUNDS.get(1));
        for (int y = 0; y < frame.getHeight(); y++) {
            double projected = north + (south - north) * (y + .5) / frame.getHeight();
            double latitude = Math.toDegrees(Math.atan(Math.sinh(projected)));
            int sourceY = (int) Math.floor((latitude - GRID[5]) / GRID[3] + .5) - top;
            for (int x = 0; x < frame.getWidth(); x++) {
                frame.setRGB(x, y, palette[indexed.getRaster().getSample(x, sourceY, 0)]);
            }
        }
        var bytes = new ByteArrayOutputStream();
        try (var output = new MemoryCacheImageOutputStream(bytes)) {
            if (!ImageIO.write(frame, "png", output)) throw new IOException("Missing radar encoder");
        }
        return bytes.toByteArray();
    }

    private static double mercator(double latitude) {
        return Math.log(Math.tan(Math.PI / 4 + Math.toRadians(latitude) / 2));
    }
}
