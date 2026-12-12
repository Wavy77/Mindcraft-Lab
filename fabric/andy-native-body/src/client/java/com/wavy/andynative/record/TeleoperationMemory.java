package com.wavy.andynative.record;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.wavy.andynative.BodyState;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.TeleoperationOwnership.Owner;
import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.Registries;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** A rolling timeline of one human-controlled interval in a connected world. */
public final class TeleoperationMemory {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/teleoperation_memory");
    private static final Gson GSON = new Gson();

    private final Path directory;
    private Owner owner = Owner.NONE;
    private String worldSession;
    private BufferedWriter writer;
    private BufferedWriter bodyWriter;
    private TeleoperationVision vision;
    private MotorSnapshot previousMotor;
    private long startedNanos;
    private long sequence;
    private long lastSampleTick;

    public TeleoperationMemory(Path directory) {
        this.directory = directory;
    }

    public synchronized void updateSession(Owner nextOwner, JsonObject context, long tick) {
        if (nextOwner == Owner.NONE || !context.get("connected_to_world").getAsBoolean()) {
            stop(tick, nextOwner == Owner.NONE ? "teleoperation_inactive" : "world_disconnected");
            return;
        }
        String nextWorld = context.get("world_session_id").getAsString();
        if (owner == nextOwner && nextWorld.equals(worldSession)) {
            return;
        }
        stop(tick, owner != nextOwner ? "owner_changed" : "world_changed");
        owner = nextOwner;
        worldSession = nextWorld;
        previousMotor = null;
        sequence = 0;
        lastSampleTick = tick - 10;
        startedNanos = System.nanoTime();

        String timestamp = Instant.now().toString().replace(':', '-');
        String stem = "teleop_" + timestamp;
        Path file = directory.resolve(stem + ".jsonl");
        try {
            Files.createDirectories(directory);
            writer = Files.newBufferedWriter(file, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
            JsonObject header = new JsonObject();
            header.addProperty("schema", "andy_teleoperation_memory_v1");
            header.addProperty("session_id", stem);
            header.addProperty("owner", owner.name());
            for (String key : new String[] {"world_id", "world_session_id", "dimension", "player_uuid"}) {
                header.add(key, context.get(key));
            }
            Path bodyFile = directory.resolve(stem + ".body.jsonl");
            try {
                bodyWriter = Files.newBufferedWriter(bodyFile, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
                JsonObject description = new JsonObject();
                description.addProperty("schema", "andy_stm_proprioception_v1");
                description.addProperty("file", bodyFile.getFileName().toString());
                header.add("proprioception", description);
            } catch (IOException error) {
                LOGGER.warn("Could not open Andy teleoperation proprioception {}", bodyFile, error);
            }
            Path visionFile = directory.resolve(stem + ".vision.bin");
            try {
                vision = TeleoperationVision.open(visionFile);
                JsonObject description = new JsonObject();
                description.addProperty("schema", TeleoperationVision.SCHEMA);
                description.addProperty("file", visionFile.getFileName().toString());
                description.addProperty("cells", TeleoperationVision.CELL_COUNT);
                description.addProperty("frame_bytes", TeleoperationVision.FRAME_BYTES);
                header.add("vision", description);
            } catch (IOException error) {
                LOGGER.warn("Could not open Andy teleoperation vision {}", visionFile, error);
            }
            record("session.started", header, tick);
        } catch (IOException error) {
            LOGGER.warn("Could not open Andy teleoperation memory {}", file, error);
        }
    }

    public synchronized boolean isRecording() {
        return writer != null;
    }

    public synchronized void recordMotor(MotorSnapshot motor, long tick) {
        if (writer == null) {
            return;
        }
        MotorSnapshot held = motor.withoutMouseDelta();
        if (!held.equals(previousMotor) || motor.mouseDx() != 0.0 || motor.mouseDy() != 0.0) {
            record("motor.applied", motor.toJson(), tick);
            previousMotor = held;
        }
    }

    public synchronized void sampleBody(MinecraftClient client, long tick) {
        if (writer == null || client.player == null || client.world == null) {
            return;
        }
        var player = client.player;
        JsonObject sample = new JsonObject();
        sample.addProperty("x", player.getX());
        sample.addProperty("y", player.getY());
        sample.addProperty("z", player.getZ());
        sample.addProperty("yaw", player.getYaw());
        sample.addProperty("pitch", player.getPitch());
        sample.addProperty("on_ground", player.isOnGround());
        var velocity = player.getVelocity();
        sample.addProperty("horizontal_speed", Math.hypot(velocity.x, velocity.z) * 20);
        sample.addProperty("velocity_x", velocity.x);
        sample.addProperty("velocity_y", velocity.y);
        sample.addProperty("velocity_z", velocity.z);
        if (bodyWriter != null) {
            try {
                append(bodyWriter, event("body.proprioception", sample, tick));
            } catch (IOException error) {
                LOGGER.warn("Andy teleoperation proprioception write failed", error);
                closeBody();
                record("body.proprioception", sample, tick);
            }
        } else {
            record("body.proprioception", sample, tick);
        }
        if (tick - lastSampleTick < 10) {
            return;
        }
        lastSampleTick = tick;
        var held = player.getMainHandStack();
        sample.remove("horizontal_speed");
        sample.addProperty("health", player.getHealth());
        sample.addProperty("hotbar_slot", player.getInventory().getSelectedSlot());
        sample.addProperty("held_item", Registries.ITEM.getId(held.getItem()).toString());
        sample.addProperty("held_count", held.getCount());
        sample.add("raycast", BodyState.raycastSnapshot(client));
        record("body.sample", sample, tick);
    }

    public synchronized void sampleVision(JsonObject view, long tick) {
        if (vision == null || view == null || !view.has("valid") || !view.get("valid").getAsBoolean()
            || view.getAsJsonArray("rays").size() != TeleoperationVision.CELL_COUNT) {
            return;
        }
        try {
            var additions = vision.encode(view, tick, System.nanoTime() - startedNanos);
            if (!additions.isEmpty()) {
                JsonObject data = new JsonObject();
                data.add("entries", additions);
                record("vision.palette", data, tick);
            }
            if (vision != null) vision.append(tick);
        } catch (IOException error) {
            LOGGER.warn("Andy teleoperation vision write failed", error);
            closeVision();
            JsonObject data = new JsonObject();
            data.addProperty("reason", "write_error");
            record("vision.stopped", data, tick);
        }
    }

    public synchronized void record(String type, JsonObject data, long tick) {
        if (writer == null) {
            return;
        }
        try {
            append(writer, event(type, data, tick));
        } catch (IOException error) {
            LOGGER.warn("Andy teleoperation memory write failed", error);
            closeBody();
            closeVision();
            closeWriter();
        }
    }

    private JsonObject event(String type, JsonObject data, long tick) {
        JsonObject event = new JsonObject();
        event.addProperty("type", type);
        event.addProperty("sequence", ++sequence);
        event.addProperty("client_tick", tick);
        event.addProperty("wall_time", Instant.now().toString());
        event.addProperty("elapsed_nanos", System.nanoTime() - startedNanos);
        event.add("data", data);
        return event;
    }

    private static void append(BufferedWriter output, JsonObject event) throws IOException {
        output.write(GSON.toJson(event));
        output.newLine();
        output.flush();
    }

    public synchronized void stop(long tick, String reason) {
        closeBody();
        closeVision();
        if (writer != null) {
            JsonObject footer = new JsonObject();
            footer.addProperty("reason", reason);
            record("session.ended", footer, tick);
            closeWriter();
        }
        owner = Owner.NONE;
        worldSession = null;
    }

    private void closeBody() {
        if (bodyWriter == null) return;
        try {
            bodyWriter.close();
        } catch (IOException error) {
            LOGGER.warn("Could not close Andy teleoperation proprioception", error);
        } finally {
            bodyWriter = null;
        }
    }

    private void closeVision() {
        if (vision == null) return;
        try {
            vision.close();
        } catch (IOException error) {
            LOGGER.warn("Could not close Andy teleoperation vision", error);
        } finally {
            vision = null;
        }
    }

    private void closeWriter() {
        if (writer == null) {
            return;
        }
        try {
            writer.close();
        } catch (IOException error) {
            LOGGER.warn("Could not close Andy teleoperation memory", error);
        } finally {
            writer = null;
        }
    }
}
