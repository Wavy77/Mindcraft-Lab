package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.replay.MotorProgramReplay;
import java.time.Duration;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Native right-click compatibility task for !useOn("bucket", "water|lava"). */
public final class NativeUseOnTask {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/use_on");
    private static final long TASK_TIMEOUT = Duration.ofMinutes(2).toNanos();
    private static final long VERIFY_TIMEOUT = Duration.ofSeconds(12).toNanos();
    private static final int SEARCH_RADIUS = 48;
    private static final int SEARCH_VERTICAL_RADIUS = 24;
    private static final double ARRIVAL_RADIUS = 0.18;

    private final NativeInventoryAutomation inventoryAutomation = new NativeInventoryAutomation();
    private String tool = "";
    private String targetType = "";
    private String expectedItem = "";
    private String state = "idle";
    private String phase = "idle";
    private String reason = "";
    private int toolInventoryBefore;
    private int toolInventoryObserved;
    private int resultInventoryBefore;
    private int resultInventoryObserved;
    private int hotbarSlot = -1;
    private BlockPos target;
    private NativeTargeting.InteractionStance stance;
    private long startedNanos;
    private long phaseStartedNanos;
    private boolean sourceChanged;
    private boolean statusChanged;

    public synchronized void start(
        String toolIdentifier,
        String targetIdentifier,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus
    ) {
        String normalizedTool = stripNamespace(toolIdentifier);
        String normalizedTarget = stripNamespace(targetIdentifier);
        String resultItem = expectedResultItem(normalizedTool, normalizedTarget);
        planner.cancel("use_on_started");
        replay.cancel(bus, planner, "use_on_started");
        bus.release(MotorSource.AUTONOMOUS);
        inventoryAutomation.reset();
        tool = normalizedTool;
        targetType = normalizedTarget;
        expectedItem = resultItem;
        toolInventoryBefore = 0;
        toolInventoryObserved = 0;
        resultInventoryBefore = 0;
        resultInventoryObserved = 0;
        hotbarSlot = -1;
        target = null;
        stance = null;
        sourceChanged = false;
        reason = "";
        state = "running";
        startedNanos = System.nanoTime();
        setPhase("searching", startedNanos);
    }

    public synchronized void tick(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null || client.interactionManager == null) {
            fail(client, planner, replay, bus, "BODY_NOT_IN_WORLD", nowNanos);
            return;
        }
        if (nowNanos - startedNanos > TASK_TIMEOUT) {
            fail(client, planner, replay, bus, "USE_ON_TASK_TIMEOUT", nowNanos);
            return;
        }
        switch (phase) {
            case "searching" -> search(client, planner, replay, bus, nowNanos);
            case "navigating" -> navigate(client, planner, replay, bus, nowNanos);
            case "selecting_hotbar" -> selectHotbar(client, planner, replay, bus, nowNanos);
            case "aligning" -> alignAndUse(client, planner, replay, bus, nowNanos);
            case "verifying" -> verify(client, planner, replay, bus, nowNanos);
            default -> fail(client, planner, replay, bus, "INVALID_USE_ON_PHASE", nowNanos);
        }
    }

    private void search(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        toolInventoryBefore = countItem(client, tool);
        resultInventoryBefore = countItem(client, expectedItem);
        toolInventoryObserved = toolInventoryBefore;
        resultInventoryObserved = resultInventoryBefore;
        if (toolInventoryBefore < 1) {
            fail(client, planner, replay, bus, "USE_ON_TOOL_NOT_AVAILABLE", nowNanos);
            return;
        }
        NativeTargeting.InteractionTarget found = NativeTargeting.firstPlannerReachable(
            client,
            planner,
            NativeTargeting.findSourceFluidCandidates(
                client, targetType, SEARCH_RADIUS, SEARCH_VERTICAL_RADIUS, 24, java.util.Set.of()
            )
        ).orElse(null);
        if (found == null) {
            fail(client, planner, replay, bus, "NO_REACHABLE_SOURCE_FLUID_IN_SEARCH_RADIUS", nowNanos);
            return;
        }
        target = found.block();
        stance = found.stance();
        planner.goTo(Vec3d.ofBottomCenter(stance.feet()), MotorSource.AUTONOMOUS, ARRIVAL_RADIUS);
        setPhase("navigating", nowNanos);
    }

    private void navigate(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().get("state").getAsString();
        if ("succeeded".equals(plannerState)) {
            planner.cancel("use_on_stance_reached");
            setPhase("selecting_hotbar", nowNanos);
        } else if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            fail(client, planner, replay, bus, "USE_ON_NAVIGATION_" + plannerState.toUpperCase(), nowNanos);
        }
    }

    private void selectHotbar(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        NativeInventoryAutomation.Outcome outcome = inventoryAutomation.ensureHotbar(client, tool);
        if (outcome == NativeInventoryAutomation.Outcome.WAITING) {
            bus.submit(MotorSource.AUTONOMOUS, MotorSnapshot.NEUTRAL, nowNanos);
            return;
        }
        if (outcome == NativeInventoryAutomation.Outcome.FAILED) {
            fail(client, planner, replay, bus, inventoryAutomation.reason(), nowNanos);
            return;
        }
        hotbarSlot = inventoryAutomation.readyHotbarSlot();
        setPhase("aligning", nowNanos);
    }

    private void alignAndUse(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (!isSourceFluid(client, target, targetType)) {
            fail(client, planner, replay, bus, "TARGET_SOURCE_FLUID_CHANGED_BEFORE_USE", nowNanos);
            return;
        }
        Vec3d stanceGoal = Vec3d.ofBottomCenter(stance.feet());
        double distance = new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ())
            .distanceTo(stanceGoal);
        if (distance > ARRIVAL_RADIUS + 0.05) {
            planner.goTo(stanceGoal, MotorSource.AUTONOMOUS, ARRIVAL_RADIUS);
            setPhase("navigating", nowNanos);
            return;
        }
        NativeLookController.Aim aim = NativeLookController.aimAt(client, stance.aimPoint());
        boolean raycastMatches = NativeTargeting.currentPlayerRaycastHitsSourceFluid(
            client,
            target,
            stance.aimPoint()
        );
        boolean use = aim.aligned(3.0) && raycastMatches;
        bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(
            false, false, false, false, false, false, false,
            false, use, hotbarSlot, aim.mouseDx(), aim.mouseDy()
        ), nowNanos);
        if (use) setPhase("verifying", nowNanos);
    }

    private void verify(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        bus.submit(MotorSource.AUTONOMOUS, MotorSnapshot.NEUTRAL, nowNanos);
        toolInventoryObserved = countItem(client, tool);
        resultInventoryObserved = countItem(client, expectedItem);
        sourceChanged = !isSourceFluid(client, target, targetType);
        if (resultInventoryObserved >= resultInventoryBefore + 1
            && toolInventoryObserved <= toolInventoryBefore - 1) {
            planner.cancel("use_on_inventory_verified");
            bus.release(MotorSource.AUTONOMOUS);
            state = "succeeded";
            reason = "bucket_filled_from_source";
            setPhase("succeeded", nowNanos);
        } else if (nowNanos - phaseStartedNanos > VERIFY_TIMEOUT) {
            fail(client, planner, replay, bus, "BUCKET_FILL_NOT_CONFIRMED", nowNanos);
        }
    }

    public synchronized void cancel(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why
    ) {
        if (!"running".equals(state)) return;
        inventoryAutomation.closeOpenedScreen(client);
        inventoryAutomation.reset();
        planner.cancel(why);
        replay.cancel(client, bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "interrupted";
        reason = why;
        setPhase("interrupted", System.nanoTime());
    }

    private void fail(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why,
        long nowNanos
    ) {
        inventoryAutomation.closeOpenedScreen(client);
        inventoryAutomation.reset();
        planner.cancel(why);
        replay.cancel(client, bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "failed";
        reason = why == null || why.isBlank() ? "USE_ON_FAILED" : why;
        setPhase("failed", nowNanos);
    }

    private static boolean isSourceFluid(MinecraftClient client, BlockPos pos, String targetType) {
        if (pos == null || client.world == null) return false;
        var fluid = client.world.getFluidState(pos);
        boolean matches = "water".equals(targetType)
            ? fluid.isIn(FluidTags.WATER)
            : fluid.isIn(FluidTags.LAVA);
        return matches && fluid.isStill();
    }

    private static int countItem(MinecraftClient client, String item) {
        int count = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (!stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().equals(item)) {
                count += stack.getCount();
            }
        }
        return count;
    }

    private void setPhase(String next, long nowNanos) {
        phase = next;
        phaseStartedNanos = nowNanos;
        statusChanged = true;
        LOGGER.info(
            "use_on state={} phase={} tool={} target_type={} target={} result={} reason={}",
            state,
            phase,
            tool,
            targetType,
            target,
            expectedItem,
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
        result.addProperty("task", "use_on");
        result.addProperty("state", state);
        result.addProperty("phase", phase);
        result.addProperty("reason", reason);
        result.addProperty("tool", tool);
        result.addProperty("target_type", targetType);
        result.addProperty("result_item", expectedItem);
        result.addProperty("tool_inventory_before", toolInventoryBefore);
        result.addProperty("tool_inventory_observed", toolInventoryObserved);
        result.addProperty("result_inventory_before", resultInventoryBefore);
        result.addProperty("result_inventory_observed", resultInventoryObserved);
        result.addProperty("source_changed", sourceChanged);
        if (target != null) result.add("target", coordinate(target));
        if (stance != null) result.add("interaction_stance", coordinate(stance.feet()));
        return result;
    }

    public static String expectedResultItem(String toolIdentifier, String targetIdentifier) {
        String normalizedTool = stripNamespace(toolIdentifier);
        String normalizedTarget = stripNamespace(targetIdentifier);
        if (!"bucket".equals(normalizedTool)
            || !("water".equals(normalizedTarget) || "lava".equals(normalizedTarget))) {
            throw new IllegalArgumentException("native !useOn currently supports bucket on water or lava");
        }
        return normalizedTarget + "_bucket";
    }

    private static JsonObject coordinate(BlockPos pos) {
        JsonObject result = new JsonObject();
        result.addProperty("x", pos.getX());
        result.addProperty("y", pos.getY());
        result.addProperty("z", pos.getZ());
        return result;
    }

    private static String stripNamespace(String identifier) {
        int separator = identifier.indexOf(':');
        return separator < 0 ? identifier : identifier.substring(separator + 1);
    }
}
