package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeGuiInput;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.replay.MotorProgramReplay;
import java.time.Duration;
import java.util.Map;
import java.util.Set;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.ingame.AbstractFurnaceScreen;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.screen.AbstractFurnaceScreenHandler;
import net.minecraft.screen.slot.Slot;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Native compatibility implementation for legacy !smeltItem(input, count). */
public final class NativeSmeltingTask {
    /** Safety owns the motor this tick; task deadlines must not consume its time. */
    public synchronized void pauseForSafety(long elapsedNanos) {
        if (startedNanos > 0) startedNanos += Math.max(0L, elapsedNanos);
        if (phaseStartedNanos > 0) phaseStartedNanos += Math.max(0L, elapsedNanos);
    }

    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/smelt_item");
    private static final long TASK_TIMEOUT = Duration.ofMinutes(4).toNanos();
    private static final long SCREEN_TIMEOUT = Duration.ofSeconds(15).toNanos();
    private static final long UTILITY_OPEN_TIMEOUT = Duration.ofSeconds(45).toNanos();
    private static final double FURNACE_ARRIVAL_RADIUS = 0.12;
    private static final int COOK_TICKS_PER_ITEM = 200;
    private static final Map<String, String> OUTPUTS = Map.ofEntries(
        Map.entry("raw_iron", "iron_ingot"),
        Map.entry("raw_gold", "gold_ingot"),
        Map.entry("raw_copper", "copper_ingot"),
        Map.entry("iron_ore", "iron_ingot"),
        Map.entry("gold_ore", "gold_ingot"),
        Map.entry("copper_ore", "copper_ingot"),
        Map.entry("sand", "glass"),
        Map.entry("cobblestone", "stone"),
        Map.entry("clay_ball", "brick"),
        Map.entry("netherrack", "nether_brick")
    );

    private String inputItem = "";
    private String outputItem = "";
    private String fuelItem = "";
    private String state = "idle";
    private String phase = "idle";
    private String reason = "";
    private int requested;
    private int outputInventoryBefore;
    private int outputInventoryObserved;
    private int inputInventoryBefore;
    private int inputInitialInFurnace;
    private int inputPlaced;
    private int fuelSourceInitialCount;
    private int fuelNeeded;
    private int fuelPlaced;
    private int inputSourceInventoryIndex = -1;
    private int fuelSourceInventoryIndex = -1;
    private BlockPos furnaceTarget;
    private NativeTargeting.InteractionStance furnaceStance;
    private BlockPos placedFurnaceTarget;
    private boolean furnaceInteractionStarted;
    private long startedNanos;
    private long phaseStartedNanos;
    private boolean statusChanged;

    public synchronized void start(
        String inputIdentifier,
        int count,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus
    ) {
        validateRequestedCount(count);
        String normalized = stripNamespace(inputIdentifier);
        String output = outputForInput(normalized);
        if (normalized.isBlank()) throw new IllegalArgumentException("smelting input is required");
        if (output.isBlank()) throw new IllegalArgumentException("unsupported native smelting input: " + normalized);
        planner.cancel("smelt_item_started");
        replay.cancel(bus, planner, "smelt_item_started");
        bus.release(MotorSource.AUTONOMOUS);
        inputItem = normalized;
        outputItem = output;
        requested = count;
        outputInventoryBefore = 0;
        outputInventoryObserved = 0;
        inputInventoryBefore = 0;
        inputInitialInFurnace = 0;
        inputPlaced = 0;
        fuelSourceInitialCount = 0;
        fuelNeeded = 0;
        fuelPlaced = 0;
        inputSourceInventoryIndex = -1;
        fuelSourceInventoryIndex = -1;
        fuelItem = "";
        furnaceTarget = null;
        furnaceStance = null;
        placedFurnaceTarget = null;
        furnaceInteractionStarted = false;
        reason = "";
        state = "running";
        startedNanos = System.nanoTime();
        setPhase("resolving", startedNanos);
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
            fail(client, planner, replay, bus, "SMELT_TASK_TIMEOUT", nowNanos);
            return;
        }
        switch (phase) {
            case "resolving" -> resolve(client, planner, replay, bus, nowNanos);
            case "placing_furnace" -> monitorFurnacePlacement(client, planner, replay, bus, nowNanos);
            case "finding_furnace" -> findFurnace(client, planner, replay, bus, nowNanos);
            case "navigating_to_furnace" -> navigateToFurnace(client, planner, replay, bus, nowNanos);
            case "opening_furnace" -> openFurnace(client, planner, replay, bus, nowNanos);
            case "preparing_furnace" -> prepareFurnace(client, planner, replay, bus, nowNanos);
            case "picking_input" -> pickInput(client, planner, replay, bus, nowNanos);
            case "depositing_input" -> depositInput(client, planner, replay, bus, nowNanos);
            case "returning_input" -> returnCursor(client, planner, replay, bus, nowNanos, true);
            case "picking_fuel" -> pickFuel(client, planner, replay, bus, nowNanos);
            case "depositing_fuel" -> depositFuel(client, planner, replay, bus, nowNanos);
            case "returning_fuel" -> returnCursor(client, planner, replay, bus, nowNanos, false);
            case "waiting_for_output" -> waitForOutput(client, planner, replay, bus, nowNanos);
            case "taking_output" -> takeOutput(client, planner, replay, bus, nowNanos);
            case "verifying_output" -> verifyOutput(client, planner, replay, bus, nowNanos);
            case "closing_screen" -> closeScreen(client, planner, replay, bus, nowNanos);
            default -> fail(client, planner, replay, bus, "INVALID_SMELT_PHASE", nowNanos);
        }
    }

    private void resolve(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        inputInventoryBefore = countItem(client, inputItem);
        outputInventoryBefore = countItem(client, outputItem);
        outputInventoryObserved = outputInventoryBefore;
        if (inputInventoryBefore < requested) {
            fail(client, planner, replay, bus, "SMELT_INPUT_NOT_AVAILABLE", nowNanos);
            return;
        }
        setPhase("finding_furnace", nowNanos);
    }

    private void findFurnace(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        // An owned furnace is cheaper and more reliable than traveling to a
        // previously placed world furnace. Place it locally before scanning.
        if (shouldPlaceOwnedFurnaceBeforeWorldSearch(countItem(client, "furnace"))) {
            try {
                NativeCommandPrograms.PlacementProgram placement = NativeCommandPrograms.placeNearPlayer(
                    client,
                    "furnace",
                    "native smeltItem auto-place inventory furnace"
                );
                placedFurnaceTarget = placement.target();
                replay.load(placement.program());
                replay.start(bus);
                setPhase("placing_furnace", nowNanos);
            } catch (RuntimeException error) {
                fail(client, planner, replay, bus, error.getMessage(), nowNanos);
            }
            return;
        }
        NativeTargeting.InteractionTarget found = NativeTargeting.firstPlannerReachable(
            client,
            planner,
            NativeTargeting.findBlockCandidates(client, Set.of("furnace"), 16, 8, 12, Set.of())
        ).orElse(null);
        if (planner.planningPending()) return;
        if (found == null) {
            fail(client, planner, replay, bus, "FURNACE_REQUIRED", nowNanos);
            return;
        }
        furnaceTarget = found.block();
        furnaceStance = found.stance();
        furnaceInteractionStarted = false;
        planner.goTo(Vec3d.ofBottomCenter(furnaceStance.feet()), MotorSource.AUTONOMOUS, FURNACE_ARRIVAL_RADIUS);
        setPhase("navigating_to_furnace", nowNanos);
    }

    private void monitorFurnacePlacement(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String replayState = replay.status().get("state").getAsString();
        if ("succeeded".equals(replayState)) {
            setPhase("finding_furnace", nowNanos);
        } else if ("failed".equals(replayState) || "interrupted".equals(replayState)) {
            String replayReason = replay.status().has("reason")
                ? replay.status().get("reason").getAsString()
                : "unknown";
            fail(client, planner, replay, bus, "FURNACE_PLACEMENT_FAILED:" + replayReason, nowNanos);
        }
    }

    private void navigateToFurnace(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().get("state").getAsString();
        if ("succeeded".equals(plannerState)) {
            planner.cancel("furnace_stance_reached");
            setPhase("opening_furnace", nowNanos);
        } else if ("failed".equals(plannerState) || nowNanos - phaseStartedNanos > SCREEN_TIMEOUT * 3) {
            fail(client, planner, replay, bus, "FURNACE_NAVIGATION_FAILED", nowNanos);
        }
    }

    private void openFurnace(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (client.currentScreen instanceof AbstractFurnaceScreen<?>) {
            replay.cancel(bus, planner, "furnace_screen_opened");
            bus.release(MotorSource.AUTONOMOUS);
            setPhase("preparing_furnace", nowNanos);
            return;
        }
        if (client.currentScreen != null) {
            fail(client, planner, replay, bus, "SCREEN_CONFLICT", nowNanos);
            return;
        }
        if (nowNanos - phaseStartedNanos > UTILITY_OPEN_TIMEOUT) {
            fail(client, planner, replay, bus, "FURNACE_SCREEN_TIMEOUT", nowNanos);
            return;
        }
        String replayState = replay.status().get("state").getAsString();
        if (!furnaceInteractionStarted) {
            // Load this task's own replay before interpreting status. The
            // shared replay may still say "interrupted" from the crafting
            // table that immediately preceded smelting.
            replay.load(NativeCommandPrograms.useBlock(
                furnaceTarget,
                "native smeltItem open furnace"
            ));
            replay.start(bus);
            furnaceInteractionStarted = true;
            return;
        }
        if (shouldRejectFurnaceReplay(furnaceInteractionStarted, replayState)) {
            String replayReason = replay.status().has("reason")
                ? replay.status().get("reason").getAsString()
                : "unknown";
            fail(client, planner, replay, bus, "FURNACE_INTERACTION_FAILED:" + replayReason, nowNanos);
            return;
        }
    }

    private void prepareFurnace(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        FurnaceView view = furnaceView(client);
        if (view == null) {
            fail(client, planner, replay, bus, "FURNACE_SCREEN_CLOSED", nowNanos);
            return;
        }
        if (view.output().hasStack()) {
            fail(client, planner, replay, bus, "FURNACE_OUTPUT_NOT_EMPTY", nowNanos);
            return;
        }
        if (view.input().hasStack() && !matches(view.input().getStack(), inputItem)) {
            fail(client, planner, replay, bus, "FURNACE_INPUT_OCCUPIED", nowNanos);
            return;
        }
        inputInitialInFurnace = view.input().hasStack() ? view.input().getStack().getCount() : 0;
        inputSourceInventoryIndex = findPlayerInventorySlot(view.screen(), client, inputItem, requested);
        if (inputSourceInventoryIndex < 0) {
            fail(client, planner, replay, bus, "SMELT_INPUT_STACK_NOT_AVAILABLE", nowNanos);
            return;
        }
        FuelChoice fuel = chooseFuel(view.screen(), client, requested);
        if (fuel == null) {
            fail(client, planner, replay, bus, "SMELT_FUEL_NOT_AVAILABLE", nowNanos);
            return;
        }
        fuelItem = fuel.item();
        fuelNeeded = fuel.count();
        fuelSourceInventoryIndex = fuel.inventoryIndex();
        if (view.fuel().hasStack() && !matches(view.fuel().getStack(), fuelItem)) {
            fail(client, planner, replay, bus, "FURNACE_FUEL_SLOT_OCCUPIED", nowNanos);
            return;
        }
        setPhase("picking_input", nowNanos);
    }

    private void pickInput(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        FurnaceView view = requireView(client, planner, replay, bus, nowNanos);
        if (view == null) return;
        Slot source = playerSlot(view.screen(), client, inputSourceInventoryIndex);
        if (source == null || !source.hasStack()) {
            fail(client, planner, replay, bus, "SMELT_INPUT_SLOT_MISSING", nowNanos);
            return;
        }
        NativeGuiInput.clickSlot(view.screen(), source, false);
        setPhase("depositing_input", nowNanos);
    }

    private void depositInput(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        FurnaceView view = requireView(client, planner, replay, bus, nowNanos);
        if (view == null) return;
        inputPlaced = Math.max(0, stackCount(view.input()) - inputInitialInFurnace);
        if (inputPlaced >= requested) {
            setPhase("returning_input", nowNanos);
            return;
        }
        if (view.handler().getCursorStack().isEmpty()) {
            fail(client, planner, replay, bus, "SMELT_INPUT_CURSOR_EMPTY", nowNanos);
            return;
        }
        NativeGuiInput.rightClickSlot(view.screen(), view.input());
    }

    private void pickFuel(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        FurnaceView view = requireView(client, planner, replay, bus, nowNanos);
        if (view == null) return;
        Slot source = playerSlot(view.screen(), client, fuelSourceInventoryIndex);
        if (source == null || !source.hasStack()) {
            fail(client, planner, replay, bus, "SMELT_FUEL_SLOT_MISSING", nowNanos);
            return;
        }
        fuelSourceInitialCount = stackCount(source);
        NativeGuiInput.clickSlot(view.screen(), source, false);
        setPhase("depositing_fuel", nowNanos);
    }

    private void depositFuel(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        FurnaceView view = requireView(client, planner, replay, bus, nowNanos);
        if (view == null) return;
        Slot source = playerSlot(view.screen(), client, fuelSourceInventoryIndex);
        if (source == null) {
            fail(client, planner, replay, bus, "SMELT_FUEL_SLOT_MISSING", nowNanos);
            return;
        }
        ItemStack cursor = view.handler().getCursorStack();
        if (!cursor.isEmpty() && !matches(cursor, fuelItem)) {
            fail(client, planner, replay, bus, "SMELT_FUEL_CURSOR_UNEXPECTED", nowNanos);
            return;
        }
        // Fuel can be consumed into active burn time immediately after entering
        // the slot. Net slot occupancy therefore undercounts successful transfers.
        // Track what left the picked source stack and is no longer on the cursor.
        fuelPlaced = Math.max(
            fuelPlaced,
            transferredFromSource(fuelSourceInitialCount, stackCount(source), cursor.getCount())
        );
        if (fuelPlaced >= fuelNeeded) {
            setPhase("returning_fuel", nowNanos);
            return;
        }
        if (cursor.isEmpty()) {
            fail(client, planner, replay, bus, "SMELT_FUEL_CURSOR_EMPTY", nowNanos);
            return;
        }
        NativeGuiInput.rightClickSlot(view.screen(), view.fuel());
    }

    private void returnCursor(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos,
        boolean input
    ) {
        FurnaceView view = requireView(client, planner, replay, bus, nowNanos);
        if (view == null) return;
        if (!view.handler().getCursorStack().isEmpty()) {
            int index = input ? inputSourceInventoryIndex : fuelSourceInventoryIndex;
            Slot source = playerSlot(view.screen(), client, index);
            if (source == null) {
                fail(client, planner, replay, bus, "SMELT_RETURN_SLOT_MISSING", nowNanos);
                return;
            }
            NativeGuiInput.clickSlot(view.screen(), source, false);
            return;
        }
        setPhase(input ? "picking_fuel" : "waiting_for_output", nowNanos);
    }

    private void waitForOutput(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        FurnaceView view = requireView(client, planner, replay, bus, nowNanos);
        if (view == null) return;
        if (view.output().hasStack() && !matches(view.output().getStack(), outputItem)) {
            fail(client, planner, replay, bus, "UNEXPECTED_SMELT_OUTPUT", nowNanos);
            return;
        }
        if (stackCount(view.output()) >= requested) {
            setPhase("taking_output", nowNanos);
        }
    }

    private void takeOutput(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        FurnaceView view = requireView(client, planner, replay, bus, nowNanos);
        if (view == null) return;
        if (!view.output().hasStack() || !matches(view.output().getStack(), outputItem)) {
            setPhase("waiting_for_output", nowNanos);
            return;
        }
        NativeGuiInput.clickSlot(view.screen(), view.output(), true);
        setPhase("verifying_output", nowNanos);
    }

    private void verifyOutput(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        outputInventoryObserved = countItem(client, outputItem);
        if (outputInventoryObserved >= outputInventoryBefore + requested) {
            setPhase("closing_screen", nowNanos);
        } else if (nowNanos - phaseStartedNanos > SCREEN_TIMEOUT) {
            fail(client, planner, replay, bus, "SMELT_INVENTORY_DELTA_NOT_CONFIRMED", nowNanos);
        }
    }

    private void closeScreen(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (client.currentScreen != null) {
            NativeGuiInput.pressEscape(client.currentScreen);
            return;
        }
        planner.cancel("smelt_item_complete");
        bus.release(MotorSource.AUTONOMOUS);
        state = "succeeded";
        reason = "requested_items_smelted";
        setPhase("succeeded", nowNanos);
    }

    public synchronized void cancel(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why
    ) {
        if (!"running".equals(state)) return;
        if (client.currentScreen instanceof AbstractFurnaceScreen<?>) {
            NativeGuiInput.pressEscape(client.currentScreen);
        }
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
        if (client.currentScreen instanceof AbstractFurnaceScreen<?>) {
            NativeGuiInput.pressEscape(client.currentScreen);
        }
        planner.cancel(why);
        replay.cancel(client, bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "failed";
        reason = why == null || why.isBlank() ? "SMELT_FAILED" : why;
        setPhase("failed", nowNanos);
    }

    private FurnaceView requireView(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        FurnaceView view = furnaceView(client);
        if (view == null) fail(client, planner, replay, bus, "FURNACE_SCREEN_CLOSED", nowNanos);
        return view;
    }

    private static FurnaceView furnaceView(MinecraftClient client) {
        if (!(client.currentScreen instanceof AbstractFurnaceScreen<?> screen)) return null;
        if (!(screen.getScreenHandler() instanceof AbstractFurnaceScreenHandler handler)) return null;
        return new FurnaceView(screen, handler, handler.getSlot(0), handler.getSlot(1), handler.getOutputSlot());
    }

    private static FuelChoice chooseFuel(AbstractFurnaceScreen<?> screen, MinecraftClient client, int itemCount) {
        FuelChoice best = null;
        for (int inventoryIndex = 0; inventoryIndex < 36; inventoryIndex++) {
            ItemStack stack = client.player.getInventory().getStack(inventoryIndex);
            if (stack.isEmpty()) continue;
            int ticks = client.world.getFuelRegistry().getFuelTicks(stack);
            if (ticks <= 0) continue;
            String item = Registries.ITEM.getId(stack.getItem()).getPath();
            if ("lava_bucket".equals(item)) continue;
            int needed = (itemCount * COOK_TICKS_PER_ITEM + ticks - 1) / ticks;
            if (stack.getCount() < needed || playerSlot(screen, client, inventoryIndex) == null) continue;
            FuelChoice candidate = new FuelChoice(item, inventoryIndex, needed, ticks);
            if (best == null || candidate.count() < best.count()
                || (candidate.count() == best.count() && candidate.ticksPerItem() < best.ticksPerItem())) {
                best = candidate;
            }
        }
        return best;
    }

    private static int findPlayerInventorySlot(
        AbstractFurnaceScreen<?> screen,
        MinecraftClient client,
        String item,
        int minimumCount
    ) {
        for (int inventoryIndex = 0; inventoryIndex < 36; inventoryIndex++) {
            ItemStack stack = client.player.getInventory().getStack(inventoryIndex);
            if (matches(stack, item) && stack.getCount() >= minimumCount
                && playerSlot(screen, client, inventoryIndex) != null) {
                return inventoryIndex;
            }
        }
        return -1;
    }

    private static Slot playerSlot(AbstractFurnaceScreen<?> screen, MinecraftClient client, int inventoryIndex) {
        for (Slot slot : screen.getScreenHandler().slots) {
            if (slot.inventory == client.player.getInventory() && slot.getIndex() == inventoryIndex) return slot;
        }
        return null;
    }

    private static int countItem(MinecraftClient client, String item) {
        int count = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (matches(stack, item)) count += stack.getCount();
        }
        return count;
    }

    private static boolean matches(ItemStack stack, String item) {
        return !stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().equals(stripNamespace(item));
    }

    private static int stackCount(Slot slot) {
        return slot.hasStack() ? slot.getStack().getCount() : 0;
    }

    static int transferredFromSource(int initialSourceCount, int remainingSourceCount, int cursorCount) {
        return Math.max(0, initialSourceCount - remainingSourceCount - cursorCount);
    }

    private void setPhase(String next, long nowNanos) {
        phase = next;
        phaseStartedNanos = nowNanos;
        statusChanged = true;
        LOGGER.info(
            "smelt_item state={} phase={} input={} output={} progress={}/{} furnace={} fuel={}x{} reason={}",
            state,
            phase,
            inputItem,
            outputItem,
            Math.max(0, outputInventoryObserved - outputInventoryBefore),
            requested,
            furnaceTarget,
            fuelItem,
            fuelNeeded,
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
        result.addProperty("task", "smelt_item");
        result.addProperty("state", state);
        result.addProperty("phase", phase);
        result.addProperty("reason", reason);
        result.addProperty("item", inputItem);
        result.addProperty("output_item", outputItem);
        result.addProperty("requested", requested);
        result.addProperty("smelted", Math.max(0, outputInventoryObserved - outputInventoryBefore));
        result.addProperty("inventory_before", outputInventoryBefore);
        result.addProperty("inventory_observed", outputInventoryObserved);
        result.addProperty("fuel_item", fuelItem);
        result.addProperty("fuel_requested", fuelNeeded);
        result.addProperty("fuel_inserted", fuelPlaced);
        result.addProperty("input_inserted", inputPlaced);
        if (furnaceTarget != null) result.add("target", coordinate(furnaceTarget));
        if (placedFurnaceTarget != null) result.add("placed_furnace_target", coordinate(placedFurnaceTarget));
        return result;
    }

    public static void validateRequestedCount(int count) {
        if (count < 1 || count > 64) {
            throw new IllegalArgumentException("smelt item count must be between 1 and 64");
        }
    }

    static boolean shouldPlaceOwnedFurnaceBeforeWorldSearch(int inventoryCount) {
        return inventoryCount > 0;
    }

    static boolean shouldRejectFurnaceReplay(boolean interactionStarted, String replayState) {
        return interactionStarted
            && ("failed".equals(replayState) || "interrupted".equals(replayState));
    }

    public static String outputForInput(String inputIdentifier) {
        return OUTPUTS.getOrDefault(stripNamespace(inputIdentifier), "");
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

    private record FurnaceView(
        AbstractFurnaceScreen<?> screen,
        AbstractFurnaceScreenHandler handler,
        Slot input,
        Slot fuel,
        Slot output
    ) {
    }

    private record FuelChoice(String item, int inventoryIndex, int count, int ticksPerItem) {
    }
}
