package com.wavy.andynative.replay;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.ipc.LocalIpcServer;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.world.ClientWorld;

public final class ActionMotionReplay {
    private static final Set<String> KEYS = Set.of(
        "forward", "backward", "left", "right", "jump", "sprint", "sneak", "mouse_dx", "mouse_dy");
    private static final int MAX_TICKS = 600;
    private static final int MAX_SETTLE_TICKS = 36;
    private static final long DEADLINE_NANOS = 35_000_000_000L;

    private Run run;

    private static final class Run {
        String id;
        List<MotorSnapshot> frames;
        ClientWorld world;
        LocalIpcServer.Peer peer;
        Consumer<JsonObject> publish;
        final JsonArray poses = new JsonArray();
        final JsonArray applied = new JsonArray();
        boolean captureApplied;
        long deadline;
        int index;
    }

    public boolean active() {
        return run != null;
    }

    public void start(MinecraftClient client, MotorIntentBus bus, LocalIpcServer.Peer peer, JsonObject input,
                      Runnable takeMotorOwnership, Consumer<JsonObject> publish) {
        start(client, bus, peer, input, takeMotorOwnership, publish, false);
    }

    public void start(MinecraftClient client, MotorIntentBus bus, LocalIpcServer.Peer peer, JsonObject input,
                      Runnable takeMotorOwnership, Consumer<JsonObject> publish, boolean captureApplied) {
        if (active()) throw new IllegalStateException("ACTION_MOTION_BUSY");
        if (!ready(client)) throw new IllegalStateException("ACTION_MOTION_WORLD_REQUIRED");
        if (input.has("on_ground") && !input.get("on_ground").isJsonNull()
            && client.player.isOnGround() != input.get("on_ground").getAsBoolean()) {
            throw new IllegalStateException("ACTION_MOTION_START_CONTEXT");
        }
        String id = UUID.fromString(input.get("id").getAsString()).toString();
        JsonArray program = input.getAsJsonArray("frames");
        if (program == null || program.isEmpty() || program.size() > MAX_TICKS) {
            throw new IllegalArgumentException("ACTION_MOTION_INVALID_PROGRAM");
        }
        List<MotorSnapshot> frames = new ArrayList<>(program.size());
        for (var element : program) {
            JsonObject json = element.getAsJsonObject();
            if (!KEYS.containsAll(json.keySet())) throw new IllegalArgumentException("ACTION_MOTION_INVALID_PROGRAM");
            var frame = MotorSnapshot.fromJson(json);
            if (!validDelta(frame.mouseDx()) || !validDelta(frame.mouseDy())) {
                throw new IllegalArgumentException("ACTION_MOTION_INVALID_PROGRAM");
            }
            frames.add(frame);
        }
        if (!peer.isOpen()) throw new IllegalStateException("ACTION_MOTION_PEER_CLOSED");
        takeMotorOwnership.run();
        run = new Run();
        run.id = id;
        run.frames = frames;
        run.world = client.world;
        run.peer = peer;
        run.publish = publish;
        run.captureApplied = captureApplied;
        run.deadline = System.nanoTime() + DEADLINE_NANOS;
        bus.setReplayActive(true);
        publish.accept(status(run, "running", ""));
    }

    public void tick(MinecraftClient client, MotorIntentBus bus, boolean teleop, boolean safety, long now) {
        tick(client, bus, teleop, safety, now, false);
    }

    public void tick(MinecraftClient client, MotorIntentBus bus, boolean teleop, boolean safety, long now,
                     boolean reached) {
        if (run == null) return;
        var player = client.player;
        boolean died = run.captureApplied && player != null && !player.isAlive() && client.world == run.world;
        if (!run.peer.isOpen() || now >= run.deadline || teleop || !ready(client) && !died || client.world != run.world) {
            stop(bus, safety ? "Water safety took control." : "Control, world, or BODY availability changed.");
            return;
        }
        var pose = new JsonObject();
        pose.addProperty("tick", run.index);
        pose.addProperty("x", player.getX());
        pose.addProperty("y", player.getY());
        pose.addProperty("z", player.getZ());
        pose.addProperty("yaw", player.getYaw());
        pose.addProperty("pitch", player.getPitch());
        pose.addProperty("on_ground", player.isOnGround());
        pose.addProperty("health", player.getHealth());
        pose.addProperty("fall_distance", player.fallDistance);
        run.poses.add(pose);

        if (died) {
            finish(bus, "physical_failure", "player_died");
            return;
        }
        if (safety) {
            finish(bus, run.captureApplied ? "safety" : "stopped", "Water safety took control.");
            return;
        }
        if (reached) {
            finish(bus, "completed", "target_reached");
            return;
        }

        if (run.index >= run.frames.size()) {
            if (run.captureApplied && !player.isOnGround() && run.index < run.frames.size() + MAX_SETTLE_TICKS) {
                run.index++;
                bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, now);
                return;
            }
            finish(bus, "completed", "");
            return;
        }
        bus.submit(MotorSource.REPLAY, run.frames.get(run.index++), now);
    }

    public void recordApplied(MotorSource source, MotorSnapshot snapshot) {
        if (run == null || !run.captureApplied || run.index == 0) return;
        var applied = snapshot.toJson();
        applied.addProperty("tick", run.index);
        applied.addProperty("owner", source.name());
        run.applied.add(applied);
    }

    public void stop(MotorIntentBus bus, LocalIpcServer.Peer peer, String id) {
        if (run != null && run.peer == peer && run.id.equals(id)) stop(bus, "Stopped from Skill Dotter.");
    }

    public void stop(MotorIntentBus bus, String reason) {
        if (run != null) finish(bus, "stopped", reason);
    }

    private void finish(MotorIntentBus bus, String state, String reason) {
        Run finished = run;
        run = null;
        bus.release(MotorSource.REPLAY);
        if (!finished.peer.isOpen()) return;
        var result = status(finished, state, reason);
        result.add("poses", finished.poses);
        if (finished.captureApplied) result.add("motors", finished.applied);
        finished.publish.accept(result);
    }

    private static JsonObject status(Run run, String state, String reason) {
        var result = new JsonObject();
        result.addProperty("id", run.id);
        result.addProperty("state", state);
        result.addProperty("ticks", run.index);
        result.addProperty("total", run.frames.size());
        result.addProperty("reason", reason);
        return result;
    }

    private static boolean ready(MinecraftClient client) {
        return client.world != null && client.player != null && client.player.isAlive() && client.currentScreen == null;
    }

    private static boolean validDelta(double delta) {
        return Double.isFinite(delta) && Math.abs(delta) <= 600;
    }
}
