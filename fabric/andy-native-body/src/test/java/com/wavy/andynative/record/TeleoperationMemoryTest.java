package com.wavy.andynative.record;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.TeleoperationOwnership.Owner;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class TeleoperationMemoryTest {
    @TempDir Path directory;

    @Test
    void journalsHumanMotorTransitionsMouseAndBlockResultsUntilRelease() throws IOException {
        var memory = new TeleoperationMemory(directory);
        var context = context("world-a");
        var heldAttack = new MotorSnapshot(
            true, false, false, false, false, false, false, true, false, 2, 0, 0);

        memory.updateSession(Owner.NONE, context, 10);
        memory.recordMotor(heldAttack, 10);
        assertTrue(files().isEmpty());

        memory.updateSession(Owner.REMOTE_OPERATOR, context, 11);
        memory.recordMotor(MotorSnapshot.NEUTRAL, 11);
        memory.recordMotor(heldAttack, 12);
        memory.updateSession(Owner.REMOTE_OPERATOR, context, 13);
        memory.recordMotor(heldAttack, 13);
        memory.recordMotor(heldAttack.withMouseDelta(3, -2), 14);
        memory.recordMotor(heldAttack, 15);

        var broken = new JsonObject();
        broken.addProperty("block", "minecraft:stone");
        broken.addProperty("x", 6);
        memory.record("block.broken", broken, 15);
        memory.recordMotor(MotorSnapshot.NEUTRAL, 16);
        memory.stop(17, "teleoperation_released");
        memory.recordMotor(heldAttack, 18);

        assertFalse(memory.isRecording());
        assertEquals(3, files().size());
        List<JsonObject> events = read(timelines().getFirst());
        var body = events.getFirst().getAsJsonObject("data").getAsJsonObject("proprioception");
        assertEquals("andy_stm_proprioception_v1", body.get("schema").getAsString());
        assertTrue(Files.isRegularFile(directory.resolve(body.get("file").getAsString())));
        assertEquals(
            List.of("session.started", "motor.applied", "motor.applied", "motor.applied",
                "block.broken", "motor.applied", "session.ended"),
            events.stream().map(event -> event.get("type").getAsString()).toList()
        );
        assertEquals(List.of(11, 11, 12, 14, 15, 16, 17),
            events.stream().map(event -> event.get("client_tick").getAsInt()).toList());
        for (int index = 0; index < events.size(); index++) {
            assertEquals(index + 1, events.get(index).get("sequence").getAsInt());
            assertTrue(events.get(index).get("elapsed_nanos").getAsLong() >= 0);
        }
        assertEquals("REMOTE_OPERATOR", events.getFirst().getAsJsonObject("data").get("owner").getAsString());
        assertTrue(events.get(2).getAsJsonObject("data").get("attack").getAsBoolean());
        assertEquals(3.0, events.get(3).getAsJsonObject("data").get("mouse_dx").getAsDouble());
        assertEquals(broken, events.get(4).getAsJsonObject("data"));
        assertFalse(events.get(5).getAsJsonObject("data").get("attack").getAsBoolean());
    }

    @Test
    void splitsTheTimelineWhenOwnershipOrWorldChanges() throws IOException {
        var memory = new TeleoperationMemory(directory);
        memory.updateSession(Owner.REMOTE_OPERATOR, context("world-a"), 1);
        memory.updateSession(Owner.LOCAL_BODY, context("world-a"), 2);
        memory.updateSession(Owner.LOCAL_BODY, context("world-b"), 3);
        var disconnected = new JsonObject();
        disconnected.addProperty("connected_to_world", false);
        memory.updateSession(Owner.LOCAL_BODY, disconnected, 4);

        assertFalse(memory.isRecording());
        var files = timelines();
        assertEquals(3, files.size());
        assertEquals("owner_changed", read(files.get(0)).getLast().getAsJsonObject("data").get("reason").getAsString());
        assertEquals("world_changed", read(files.get(1)).getLast().getAsJsonObject("data").get("reason").getAsString());
        assertEquals("world_disconnected", read(files.get(2)).getLast().getAsJsonObject("data").get("reason").getAsString());
    }

    @Test
    void recordsFixedWidthVisionFramesAndPublishesThePaletteOnce() throws IOException {
        var memory = new TeleoperationMemory(directory);
        var view = view();
        memory.sampleVision(view, 20);
        assertTrue(files().isEmpty());

        memory.updateSession(Owner.LOCAL_BODY, context("world-a"), 21);
        memory.sampleVision(view, 21);
        memory.sampleVision(view, 22);
        memory.stop(23, "body_hotkey");
        memory.sampleVision(view, 24);

        var events = read(timelines().getFirst());
        assertEquals(List.of("session.started", "vision.palette", "session.ended"),
            events.stream().map(event -> event.get("type").getAsString()).toList());
        var header = events.getFirst().getAsJsonObject("data").getAsJsonObject("vision");
        assertEquals(49, header.get("cells").getAsInt());
        assertEquals(644, header.get("frame_bytes").getAsInt());
        var palette = events.get(1).getAsJsonObject("data").getAsJsonArray("entries");
        assertEquals(1, palette.size());
        assertEquals("minecraft:water", palette.get(0).getAsJsonObject().get("fluid").getAsString());

        var bytes = Files.readAllBytes(directory.resolve(header.get("file").getAsString()));
        assertEquals(8 + 2 * 644, bytes.length);
        assertEquals("ANDYOBS1", new String(bytes, 0, 8, StandardCharsets.US_ASCII));
        var frame = ByteBuffer.wrap(bytes);
        assertEquals(21, frame.getLong(8));
        assertEquals(-12.25, frame.getDouble(24));
        assertEquals(90.0F, frame.getFloat(56));
        assertEquals(2, Short.toUnsignedInt(frame.getShort(64)));
        assertEquals(3250, Short.toUnsignedInt(frame.getShort(66)));
        assertEquals(BlockPos.asLong(-15, -60, 8), frame.getLong(68));
        assertEquals(1, Short.toUnsignedInt(frame.getShort(76)));
        assertEquals(0, Short.toUnsignedInt(frame.getShort(88)));
        assertEquals(22, frame.getLong(8 + 644));
    }

    private static JsonObject view() {
        var block = new JsonObject();
        block.addProperty("x", -15);
        block.addProperty("y", -60);
        block.addProperty("z", 8);
        block.addProperty("block", "minecraft:water");
        block.addProperty("fluid", "minecraft:water");
        block.addProperty("source_fluid", true);
        var hit = new JsonObject();
        hit.addProperty("type", "block");
        hit.add("block", block.deepCopy());
        hit.addProperty("distance", 3.25);
        var unavailable = new JsonObject();
        unavailable.addProperty("type", "unavailable");
        var miss = new JsonObject();
        miss.addProperty("type", "miss");
        var rays = new JsonArray();
        rays.add(hit);
        rays.add(unavailable);
        for (int cell = 2; cell < 49; cell++) rays.add(miss);
        var blocks = new JsonArray();
        blocks.add(block);

        var eye = new JsonObject();
        eye.addProperty("x", -12.25);
        eye.addProperty("y", -60.0);
        eye.addProperty("z", 8.5);
        var view = new JsonObject();
        view.addProperty("valid", true);
        view.addProperty("yaw", 90);
        view.addProperty("pitch", -10);
        view.addProperty("vertical_fov", 90);
        view.addProperty("aspect", 1.75);
        view.add("eye", eye);
        view.add("rays", rays);
        view.add("blocks", blocks);
        return view;
    }

    private static JsonObject context(String worldSession) {
        var context = new JsonObject();
        context.addProperty("connected_to_world", true);
        context.addProperty("world_id", "test");
        context.addProperty("world_session_id", worldSession);
        context.addProperty("dimension", "minecraft:overworld");
        context.addProperty("player_uuid", "andy");
        return context;
    }

    private List<Path> files() throws IOException {
        try (var paths = Files.list(directory)) {
            return paths.sorted().toList();
        }
    }

    private List<Path> timelines() throws IOException {
        return files().stream().filter(path -> path.toString().endsWith(".jsonl")
            && !path.toString().endsWith(".body.jsonl")).toList();
    }

    private static List<JsonObject> read(Path path) throws IOException {
        return Files.readAllLines(path).stream().map(line -> JsonParser.parseString(line).getAsJsonObject()).toList();
    }
}
