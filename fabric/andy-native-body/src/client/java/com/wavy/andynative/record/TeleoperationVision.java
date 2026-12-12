package com.wavy.andynative.record;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.perception.ViewRayGrid;
import java.io.BufferedOutputStream;
import java.io.Closeable;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.util.math.BlockPos;

/** The fixed-width view frames accompanying a single teleoperation timeline. */
final class TeleoperationVision implements Closeable {
    static final String SCHEMA = "andy_teleoperation_vision_v1";
    private static final byte[] MAGIC = "ANDYOBS1".getBytes(StandardCharsets.US_ASCII);
    static final int CELL_COUNT = ViewRayGrid.WIDTH * ViewRayGrid.WIDTH;
    static final int FRAME_BYTES = 56 + 12 * CELL_COUNT;
    private static final int MISS = 0;
    private static final int UNAVAILABLE = 1;

    private record Material(String block, String fluid, boolean sourceFluid) {}

    private final BufferedOutputStream output;
    private final ByteBuffer frame = ByteBuffer.allocate(FRAME_BYTES);
    private final Map<Material, Integer> palette = new HashMap<>();
    private final Map<Long, Integer> frameMaterials = new HashMap<>();

    private TeleoperationVision(BufferedOutputStream output) {
        this.output = output;
    }

    static TeleoperationVision open(Path path) throws IOException {
        var output = new BufferedOutputStream(Files.newOutputStream(path, StandardOpenOption.CREATE_NEW));
        try {
            output.write(MAGIC);
            output.flush();
            return new TeleoperationVision(output);
        } catch (IOException error) {
            try {
                output.close();
            } catch (IOException closeError) {
                error.addSuppressed(closeError);
            }
            throw error;
        }
    }

    /** Prepare the frame and return new palette entries to publish before writing it. */
    JsonArray encode(JsonObject view, long tick, long elapsedNanos) throws IOException {
        frameMaterials.clear();
        JsonArray additions = new JsonArray();
        for (var entry : view.getAsJsonArray("blocks")) {
            JsonObject block = entry.getAsJsonObject();
            var material = new Material(block.get("block").getAsString(), block.get("fluid").getAsString(),
                block.get("source_fluid").getAsBoolean());
            Integer code = palette.get(material);
            if (code == null) {
                code = palette.size() + 2;
                if (code > 0xFFFF) throw new IOException("Teleoperation vision palette exhausted");
                palette.put(material, code);
                JsonObject addition = new JsonObject();
                addition.addProperty("code", code);
                addition.addProperty("block", material.block());
                addition.addProperty("fluid", material.fluid());
                addition.addProperty("source_fluid", material.sourceFluid());
                additions.add(addition);
            }
            frameMaterials.put(packPosition(block), code);
        }

        var eye = view.getAsJsonObject("eye");
        frame.clear();
        frame.putLong(tick).putLong(elapsedNanos);
        frame.putDouble(eye.get("x").getAsDouble()).putDouble(eye.get("y").getAsDouble()).putDouble(eye.get("z").getAsDouble());
        frame.putFloat(view.get("yaw").getAsFloat()).putFloat(view.get("pitch").getAsFloat());
        frame.putFloat(view.get("vertical_fov").getAsFloat()).putFloat(view.get("aspect").getAsFloat());
        for (var entry : view.getAsJsonArray("rays")) {
            JsonObject ray = entry.getAsJsonObject();
            if (ray.has("block")) {
                long position = packPosition(ray.getAsJsonObject("block"));
                int code = frameMaterials.getOrDefault(position, UNAVAILABLE);
                int distance = (int) Math.round(ray.get("distance").getAsDouble() * 1_000);
                frame.putShort((short) code).putShort((short) distance).putLong(position);
            } else {
                int code = "miss".equals(ray.get("type").getAsString()) ? MISS : UNAVAILABLE;
                frame.putShort((short) code).putShort((short) 0).putLong(0);
            }
        }
        return additions;
    }

    void append(long tick) throws IOException {
        output.write(frame.array());
        if (tick % 20 == 0) output.flush();
    }

    private static long packPosition(JsonObject block) {
        return BlockPos.asLong(block.get("x").getAsInt(), block.get("y").getAsInt(), block.get("z").getAsInt());
    }

    @Override
    public void close() throws IOException {
        output.close();
    }
}
