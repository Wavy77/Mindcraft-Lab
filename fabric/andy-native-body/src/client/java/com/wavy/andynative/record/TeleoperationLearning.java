package com.wavy.andynative.record;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.HeldMotorAction;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.ipc.LocalIpcServer;
import com.wavy.andynative.perception.EyeRayPerception;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.Registries;
import net.minecraft.util.Hand;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;

public final class TeleoperationLearning {
    public static final long SESSION_LEASE_NANOS = 5_000_000_000L;
    public static final long HOLD_LEASE_NANOS = 550_000_000L;
    private static final int SETTLE_TICKS = 6;

    private final LocalIpcServer server;
    private LocalIpcServer.Peer peer;
    private String id;
    private String worldSession;
    private String owner;
    private long renewed;
    private long sequence;
    private MotorSnapshot previousMotor;
    private HeldMotorAction previousHeld;
    private BlockHitResult placementHit;
    private BlockPos attackTarget;
    private long attackTick;
    private final Map<BlockPos, Pending> pending = new HashMap<>();

    public record Action(BlockPos position, BlockState before, JsonObject data) {}
    private record Pending(Action action, BlockState result, long settleTick) {}

    public TeleoperationLearning(LocalIpcServer server) {
        this.server = server;
    }

    public boolean active() { return peer != null; }

    public boolean owns(LocalIpcServer.Peer sender, String sessionId) {
        return active() && peer == sender && id.equals(sessionId);
    }

    public boolean valid(String world, String currentOwner, long now) {
        return active() && worldSession.equals(world) && owner.equals(currentOwner)
            && now - renewed < SESSION_LEASE_NANOS;
    }

    public void start(LocalIpcServer.Peer sender, String sessionId, String currentOwner, JsonObject context, long tick, long now) {
        peer = sender;
        id = sessionId;
        worldSession = context.get("world_session_id").getAsString();
        owner = currentOwner;
        renewed = now;
        sequence = 0;
        previousMotor = null;
        previousHeld = HeldMotorAction.NONE;
        var data = context.deepCopy();
        data.addProperty("owner", owner);
        emit("session.started", data, tick);
    }

    public void renew(long receivedNanos) { renewed = receivedNanos; }

    public void finish(MinecraftClient client, long tick, String reason, boolean sameWorld) {
        if (!active()) return;
        if (sameWorld && client.world != null) settle(client, tick, true);
        for (Pending edit : pending.values()) complete(edit, "unverified", tick);
        pending.clear();
        attackTarget = null;
        placementHit = null;
        var data = new JsonObject();
        data.addProperty("reason", reason);
        emit("session.ended", data, tick);
        peer = null;
    }

    public boolean sameWorld(String world) { return active() && worldSession.equals(world); }

    public void motor(MotorSnapshot motor, MotorSnapshot panel, HeldMotorAction held, long tick) {
        if (!active()) return;
        if (!motor.attack()) attackTarget = null;
        var current = motor.withoutMouseDelta();
        if (!current.equals(previousMotor) || held != previousHeld || motor.mouseDx() != 0 || motor.mouseDy() != 0) {
            var data = motor.toJson();
            data.addProperty("panel_motor", held.id());
            if (held != HeldMotorAction.NONE) data.add("panel_requested", panel.toJson());
            emit("motor.applied", data, tick);
            previousMotor = current;
            previousHeld = held;
        }
    }

    public void hold(HeldMotorAction action, boolean active, long tick) {
        var data = new JsonObject();
        data.addProperty("motor", action.id());
        data.addProperty("active", active);
        emit("motor.panel", data, tick);
    }

    public void observeAttack(BlockPos pos, long tick) {
        if (!active() || pos.equals(attackTarget)) return;
        attackTarget = pos.toImmutable();
        attackTick = tick;
    }

    public void setPlacementHit(BlockHitResult hit) { placementHit = hit; }

    public Action beforeBreak(MinecraftClient client, BlockPos pos, long tick) {
        if (!active() || client.player == null || client.world == null) return null;
        BlockHitResult hit = client.crosshairTarget instanceof BlockHitResult block
            && block.getType() == net.minecraft.util.hit.HitResult.Type.BLOCK && pos.equals(block.getBlockPos()) ? block : null;
        return before(client, "break_block", pos, hit, Hand.MAIN_HAND, tick, pos.equals(attackTarget) ? attackTick : tick);
    }

    public Action beforePlacement(MinecraftClient client, BlockPos pos, Hand hand, long tick) {
        if (!active() || client.player == null || client.world == null || placementHit == null) return null;
        return before(client, "place_block", pos, placementHit, hand, tick, tick);
    }

    private static Action before(MinecraftClient client, String type, BlockPos pos, BlockHitResult hit, Hand hand, long tick, long startTick) {
        var before = client.world.getBlockState(pos);
        var data = new JsonObject();
        data.addProperty("action", type);
        data.addProperty("interaction_tick", tick);
        data.addProperty("motor_start_tick", startTick);
        data.add("result_coord", EyeRayPerception.coordinate(pos));
        data.addProperty("previous_block", blockId(before));
        data.addProperty("previous_state", before.toString());
        data.addProperty("hand", hand == Hand.MAIN_HAND ? "main_hand" : "off_hand");
        data.addProperty("item", Registries.ITEM.getId(client.player.getStackInHand(hand).getItem()).toString());
        if (hit != null) {
            data.add("clicked_block", EyeRayPerception.coordinate(hit.getBlockPos()));
            data.addProperty("clicked_face", hit.getSide().asString());
            data.add("hit_point", EyeRayPerception.vector(hit.getPos()));
        }
        data.add("before_view", view(client));
        return new Action(pos.toImmutable(), before, data);
    }

    public void changed(MinecraftClient client, Action action, boolean successful, long tick) {
        if (!active() || action == null || !successful || client.world == null) return;
        var state = client.world.getBlockState(action.position());
        if (action.before().equals(state)) return;
        // Separate consecutive edits to the same coordinate from rollback of one edit.
        var prior = pending.remove(action.position());
        if (prior != null) complete(prior, matchesResult(prior, action.before()) ? "client_observed" : "rolled_back", tick);
        if ("break_block".equals(action.data().get("action").getAsString())) attackTarget = null;
        action.data().addProperty("changed_tick", tick);
        action.data().addProperty("result_block", blockId(state));
        action.data().addProperty("result_state", state.toString());
        action.data().add("after_view", view(client));
        pending.put(action.position(), new Pending(action, state, tick + SETTLE_TICKS));
    }

    public void serverObservation(BlockPos pos, BlockState state, long tick) {
        var observed = pending.remove(pos);
        if (observed != null) complete(observed, matchesResult(observed, state) ? "server_observed" : "rolled_back", tick);
    }

    public void settle(MinecraftClient client, long tick, boolean flush) {
        if (!active() || client.world == null) return;
        var edits = pending.values().iterator();
        while (edits.hasNext()) {
            var edit = edits.next();
            if (!flush && tick < edit.settleTick()) continue;
            var position = edit.action().position();
            String outcome = !client.world.isChunkLoaded(position) ? "unverified"
                : matchesResult(edit, client.world.getBlockState(position)) ? "client_observed" : "rolled_back";
            complete(edit, outcome, tick);
            edits.remove();
        }
    }

    private static boolean matchesResult(Pending edit, BlockState observed) {
        return edit.result().isOf(edit.action().before().getBlock()) ? edit.result().equals(observed)
            : observed.isOf(edit.result().getBlock());
    }

    private void complete(Pending edit, String outcome, long tick) {
        var data = edit.action().data();
        data.addProperty("confirmation", outcome);
        emit("action.outcome", data, tick);
    }

    private static JsonObject view(MinecraftClient client) {
        return EyeRayPerception.sample(EyeRayPerception.minecraft(client, Set.of(), Set.of()),
            EyeRayPerception.livePose(client), false);
    }

    private static String blockId(BlockState state) { return Registries.BLOCK.getId(state.getBlock()).toString(); }

    private void emit(String type, JsonObject data, long tick) {
        var event = new JsonObject();
        event.addProperty("type", type);
        event.addProperty("session_id", id);
        event.addProperty("sequence", ++sequence);
        event.addProperty("client_tick", tick);
        event.addProperty("wall_time_ms", System.currentTimeMillis());
        event.addProperty("monotonic_nanos", Long.toString(System.nanoTime()));
        event.add("data", data);
        server.send(peer, "learning.event", event);
    }
}
