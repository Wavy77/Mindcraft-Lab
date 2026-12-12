package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.planner.PlannerPort;
import java.time.Duration;
import net.minecraft.block.Block;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.ItemTags;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class NativeWoodCollector {
    /** Safety owns the motor this tick; task deadlines must not consume its time. */
    public synchronized void pauseForSafety(long elapsedNanos) {
        if (phaseStartedNanos > 0) phaseStartedNanos += Math.max(0L, elapsedNanos);
        if (targetStartedNanos > 0) targetStartedNanos += Math.max(0L, elapsedNanos);
    }

    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/collect_wood");
    private static final int SEARCH_RADIUS = 16;
    private static final int SEARCH_VERTICAL_RADIUS = 8;
    private static final long NAVIGATION_TIMEOUT = Duration.ofSeconds(30).toNanos();
    private static final long ALIGNMENT_TIMEOUT = Duration.ofSeconds(10).toNanos();
    private static final long BREAK_TIMEOUT = Duration.ofSeconds(20).toNanos();
    private static final long PICKUP_TIMEOUT = Duration.ofSeconds(8).toNanos();
    private static final long TARGET_TIMEOUT = Duration.ofSeconds(60).toNanos();
    private static final double STANCE_ARRIVAL_RADIUS = 0.75;
    private static final double AIM_TOLERANCE_DEGREES = 2.5;

    private String state = "idle";
    private String phase = "idle";
    private String reason = "";
    private int requested;
    private int collected;
    private BlockPos target;
    private NativeTargeting.InteractionStance stance;
    private Block originalBlock;
    private Item expectedDrop;
    private int inventoryBefore;
    private int inventoryObserved;
    private long phaseStartedNanos;
    private long targetStartedNanos;
    private boolean statusChanged;

    public synchronized void start(int requestedCount, PlannerPort planner, MotorIntentBus bus) {
        validateRequestedCount(requestedCount);
        planner.cancel("collect_wood_started");
        bus.release(MotorSource.AUTONOMOUS);
        requested = requestedCount;
        collected = 0;
        target = null;
        stance = null;
        originalBlock = null;
        expectedDrop = null;
        inventoryBefore = 0;
        inventoryObserved = 0;
        targetStartedNanos = 0L;
        reason = "";
        state = "running";
        setPhase("searching", System.nanoTime());
    }

    public synchronized void cancel(PlannerPort planner, MotorIntentBus bus, String why) {
        if (!"running".equals(state)) return;
        planner.cancel(why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "interrupted";
        reason = why;
        setPhase("interrupted", System.nanoTime());
    }

    public synchronized void tick(MinecraftClient client, PlannerPort planner, MotorIntentBus bus, long nowNanos) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) {
            fail(planner, bus, "BODY_NOT_IN_WORLD", nowNanos);
            return;
        }
        if (target != null && targetStartedNanos != 0L && nowNanos - targetStartedNanos > TARGET_TIMEOUT) {
            fail(planner, bus, "TARGET_TIMEOUT", nowNanos);
            return;
        }
        switch (phase) {
            case "searching" -> search(client, planner, nowNanos);
            case "navigating" -> navigate(client, planner, bus, nowNanos);
            case "aligning" -> align(client, planner, bus, nowNanos);
            case "breaking" -> breakTarget(client, planner, bus, nowNanos);
            case "collecting_drop" -> collectDrop(client, planner.forDropPickup(), bus, nowNanos);
            default -> fail(planner, bus, "INVALID_TASK_PHASE", nowNanos);
        }
    }

    private void search(MinecraftClient client, PlannerPort planner, long nowNanos) {
        NativeTargeting.InteractionTarget found = NativeTargeting.findNearestLog(
            client,
            SEARCH_RADIUS,
            SEARCH_VERTICAL_RADIUS
        ).orElse(null);
        if (found == null) {
            state = "failed";
            reason = "NO_REACHABLE_LOG_IN_SEARCH_RADIUS";
            setPhase("failed", nowNanos);
            return;
        }
        target = found.block();
        stance = found.stance();
        originalBlock = client.world.getBlockState(target).getBlock();
        expectedDrop = originalBlock.asItem();
        inventoryBefore = countLogs(client);
        inventoryObserved = inventoryBefore;
        targetStartedNanos = nowNanos;
        planner.goTo(Vec3d.ofBottomCenter(stance.feet()));
        setPhase("navigating", nowNanos);
    }

    private void navigate(
        MinecraftClient client,
        PlannerPort planner,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (targetChanged(client)) {
            fail(planner, bus, "TARGET_CHANGED_BEFORE_BREAK", nowNanos);
            return;
        }
        if (nowNanos - phaseStartedNanos > NAVIGATION_TIMEOUT) {
            fail(planner, bus, "NAVIGATION_TIMEOUT", nowNanos);
            return;
        }
        JsonObject plannerStatus = planner.status();
        String plannerState = plannerStatus.has("state") ? plannerStatus.get("state").getAsString() : "unknown";
        double distance = playerPosition(client).distanceTo(Vec3d.ofBottomCenter(stance.feet()));
        if ("succeeded".equals(plannerState) || distance <= STANCE_ARRIVAL_RADIUS) {
            planner.cancel("collect_wood_stance_reached");
            bus.submit(MotorSource.AUTONOMOUS, MotorSnapshot.NEUTRAL, nowNanos);
            setPhase("aligning", nowNanos);
        } else if ("failed".equals(plannerState)) {
            fail(planner, bus, "NAVIGATION_FAILED", nowNanos);
        }
    }

    private void align(MinecraftClient client, PlannerPort planner, MotorIntentBus bus, long nowNanos) {
        if (targetChanged(client)) {
            beginPickup(client, planner, bus, nowNanos);
            return;
        }
        if (nowNanos - phaseStartedNanos > ALIGNMENT_TIMEOUT) {
            fail(planner, bus, "RAYCAST_ALIGNMENT_TIMEOUT", nowNanos);
            return;
        }
        if (playerPosition(client).distanceTo(Vec3d.ofBottomCenter(stance.feet())) > STANCE_ARRIVAL_RADIUS + 0.5) {
            planner.goTo(Vec3d.ofBottomCenter(stance.feet()));
            setPhase("navigating", nowNanos);
            return;
        }
        NativeLookController.Aim aim = NativeLookController.aimAt(client, stance.aimPoint());
        boolean raycastMatches = raycastMatches(client, target);
        boolean aligned = aim.aligned(AIM_TOLERANCE_DEGREES) && raycastMatches;
        bus.submit(MotorSource.AUTONOMOUS, aimingSnapshot(aim, aligned), nowNanos);
        if (aligned) setPhase("breaking", nowNanos);
    }

    private void breakTarget(
        MinecraftClient client,
        PlannerPort planner,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (targetChanged(client)) {
            beginPickup(client, planner, bus, nowNanos);
            return;
        }
        if (nowNanos - phaseStartedNanos > BREAK_TIMEOUT) {
            fail(planner, bus, "BREAK_TIMEOUT", nowNanos);
            return;
        }
        NativeLookController.Aim aim = NativeLookController.aimAt(client, stance.aimPoint());
        boolean raycastMatches = raycastMatches(client, target);
        boolean attack = aim.aligned(AIM_TOLERANCE_DEGREES) && raycastMatches;
        bus.submit(MotorSource.AUTONOMOUS, aimingSnapshot(aim, attack), nowNanos);
        if (!attack) setPhase("aligning", nowNanos);
    }

    private void beginPickup(MinecraftClient client, PlannerPort planner, MotorIntentBus bus, long nowNanos) {
        bus.submit(MotorSource.AUTONOMOUS, MotorSnapshot.NEUTRAL, nowNanos);
        planner.forDropPickup().goTo(new Vec3d(target.getX() + 0.5, client.player.getY(), target.getZ() + 0.5));
        setPhase("collecting_drop", nowNanos);
    }

    private void collectDrop(
        MinecraftClient client,
        PlannerPort planner,
        MotorIntentBus bus,
        long nowNanos
    ) {
        inventoryObserved = countLogs(client);
        if (inventoryObserved > inventoryBefore) {
            collected += Math.min(inventoryObserved - inventoryBefore, requested - collected);
            planner.cancel("wood_drop_collected");
            bus.release(MotorSource.AUTONOMOUS);
            if (collected >= requested) {
                state = "succeeded";
                reason = "requested_wood_collected";
                setPhase("succeeded", nowNanos);
            } else {
                target = null;
                stance = null;
                originalBlock = null;
                expectedDrop = null;
                targetStartedNanos = 0L;
                setPhase("searching", nowNanos);
            }
            return;
        }
        if (nowNanos - phaseStartedNanos > PICKUP_TIMEOUT) {
            fail(planner, bus, "PICKUP_NOT_CONFIRMED", nowNanos);
        }
    }

    private static MotorSnapshot aimingSnapshot(NativeLookController.Aim aim, boolean attack) {
        return new MotorSnapshot(
            false, false, false, false, false, false, false,
            attack, false, -1, aim.mouseDx(), aim.mouseDy()
        );
    }

    private boolean targetChanged(MinecraftClient client) {
        return target == null || originalBlock == null
            || client.world.getBlockState(target).getBlock() != originalBlock;
    }

    private static boolean raycastMatches(MinecraftClient client, BlockPos target) {
        return client.crosshairTarget instanceof BlockHitResult hit && hit.getBlockPos().equals(target);
    }

    private static int countLogs(MinecraftClient client) {
        int count = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (!stack.isEmpty() && stack.isIn(ItemTags.LOGS)) count += stack.getCount();
        }
        return count;
    }

    private void fail(PlannerPort planner, MotorIntentBus bus, String why, long nowNanos) {
        planner.cancel(why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "failed";
        reason = why;
        setPhase("failed", nowNanos);
    }

    private void setPhase(String nextPhase, long nowNanos) {
        phase = nextPhase;
        phaseStartedNanos = nowNanos;
        statusChanged = true;
        LOGGER.info(
            "collect_wood state={} phase={} collected={}/{} target={} reason={}",
            state,
            phase,
            collected,
            requested,
            target,
            reason
        );
    }

    public synchronized boolean consumeStatusChanged() {
        boolean changed = statusChanged;
        statusChanged = false;
        return changed;
    }

    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "native_task_status_v1");
        result.addProperty("task", "collect_wood");
        result.addProperty("state", state);
        result.addProperty("phase", phase);
        result.addProperty("reason", reason);
        result.addProperty("requested", requested);
        result.addProperty("collected", collected);
        result.addProperty("inventory_before", inventoryBefore);
        result.addProperty("inventory_observed", inventoryObserved);
        if (target != null) result.add("target", coordinate(target));
        if (stance != null) result.add("stance", coordinate(stance.feet()));
        if (originalBlock != null) {
            result.addProperty("target_block", Registries.BLOCK.getId(originalBlock).toString());
        }
        if (expectedDrop != null) {
            result.addProperty("expected_drop", Registries.ITEM.getId(expectedDrop).toString());
        }
        return result;
    }

    public static void validateRequestedCount(int count) {
        if (count < 1 || count > 64) {
            throw new IllegalArgumentException("collect wood count must be between 1 and 64");
        }
    }

    private static JsonObject coordinate(BlockPos pos) {
        JsonObject result = new JsonObject();
        result.addProperty("x", pos.getX());
        result.addProperty("y", pos.getY());
        result.addProperty("z", pos.getZ());
        return result;
    }

    private static Vec3d playerPosition(MinecraftClient client) {
        return new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ());
    }
}
