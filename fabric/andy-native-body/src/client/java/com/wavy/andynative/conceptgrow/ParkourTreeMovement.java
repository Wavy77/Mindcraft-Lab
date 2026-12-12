package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptPlan;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.ipc.LocalIpcServer;
import com.wavy.andynative.replay.ActionMotionReplay;
import java.util.List;
import java.util.Objects;
import java.util.function.BiConsumer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;

/** Sequences the tree coordinate, cognition's Skill Dotter, and BODY-owned demonstration replay. */
public final class ParkourTreeMovement {
    public static final String ID = "parkour_v1";
    private static final long REPLY_TIMEOUT_NANOS = 5_000_000_000L;
    private final String requestId;
    private final LocalIpcServer.Peer peer;
    private final MotorIntentBus bus;
    private final BiConsumer<String, JsonObject> publish;
    private final ActionMotionReplay replay = new ActionMotionReplay();
    private BlockPos target;
    private int sequence;
    private long deadline;
    private String failure;

    public ParkourTreeMovement(String requestId, LocalIpcServer.Peer peer, MotorIntentBus bus,
                               BiConsumer<String, JsonObject> publish) {
        this.requestId = requestId;
        this.peer = peer;
        this.bus = bus;
        this.publish = publish;
    }

    public String failure() { return !peer.isOpen() ? "PARKOUR_COGNITION_DISCONNECTED" : failure; }
    BlockPos target() { return target; }

    void tick(MinecraftClient client, BlockPos goal, boolean reached, long now) {
        if (!Objects.equals(goal, target)) {
            stop("target_changed");
            target = goal;
        }
        if (goal == null || failure() != null) return;
        if (!replay.active() && (!client.player.isAlive() || client.currentScreen != null)) {
            stop("body_unavailable");
            failure = "PARKOUR_BODY_UNAVAILABLE";
            return;
        }
        if (replay.active()) {
            replay.tick(client, bus, false, false, now, reached);
            if (!replay.active()) return; // Publish this transition before requesting the next decision.
        }
        if (reached) {
            stop("target_reached");
            return;
        }
        if (replay.active()) return;
        if (deadline != 0) {
            if (now >= deadline) failure = "PARKOUR_DECISION_TIMEOUT";
            return;
        }
        // A demonstration is gated by its start context. Let flight finish before asking for another.
        if (!client.player.isOnGround()) return;
        deadline = now + REPLY_TIMEOUT_NANOS;
        var request = message(++sequence);
        request.add("target", ConceptPlan.coord(goal));
        request.addProperty("requested_at_ms", System.currentTimeMillis());
        publish.accept("parkour.decision", request);
    }

    public boolean owns(LocalIpcServer.Peer sender, JsonObject input) {
        return sender == peer && input.has("request_id") && requestId.equals(input.get("request_id").getAsString());
    }

    public void accept(MinecraftClient client, LocalIpcServer.Peer sender, JsonObject input, boolean safety, boolean teleop) {
        if (!owns(sender, input) || deadline == 0 || System.nanoTime() >= deadline
            || sequence != input.get("step").getAsInt()) return;
        deadline = 0;
        if (safety || teleop || client.player == null || client.world == null || !client.player.isOnGround()) {
            var outcome = message(sequence);
            outcome.addProperty("state", "stopped");
            outcome.addProperty("reason", "start_context_changed");
            publish.accept("parkour.outcome", outcome);
            return;
        }
        if (input.has("error")) {
            failure = input.get("error").getAsString();
            return;
        }
        try {
            int step = sequence;
            replay.start(client, bus, peer, input, () -> bus.clearIntent(MotorSource.AUTONOMOUS), status -> {
                if ("running".equals(status.get("state").getAsString())) return;
                stamp(status, step);
                publish.accept("parkour.outcome", status);
            }, true);
        } catch (RuntimeException error) {
            failure = error.getMessage();
        }
    }

    void stop(String reason) {
        if (deadline != 0) {
            deadline = 0;
            var outcome = message(sequence);
            outcome.addProperty("state", "stopped");
            outcome.addProperty("reason", reason);
            publish.accept("parkour.outcome", outcome);
        }
        replay.stop(bus, reason);
    }

    public void interruptForSafety(MinecraftClient client, long now) {
        if (deadline != 0) stop("water_safety");
        replay.tick(client, bus, false, true, now);
    }

    public void recordApplied(MotorSource source, MotorSnapshot snapshot) { replay.recordApplied(source, snapshot); }

    public void timeline(JsonObject frame) {
        if (failure() != null || !frame.has("connected_to_world") || !frame.get("connected_to_world").getAsBoolean()) return;
        var sample = message(sequence);
        for (String key : List.of("client_tick", "x", "y", "z", "yaw", "pitch", "on_ground", "motor")) {
            if (frame.has(key)) sample.add(key, frame.get(key));
        }
        publish.accept("parkour.timeline", sample);
    }

    private JsonObject message(int step) {
        var out = new JsonObject();
        stamp(out, step);
        return out;
    }

    private void stamp(JsonObject out, int step) {
        out.addProperty("request_id", requestId);
        out.addProperty("step", step);
    }
}
