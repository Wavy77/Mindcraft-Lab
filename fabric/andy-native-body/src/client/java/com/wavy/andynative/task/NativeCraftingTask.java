package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeGuiInput;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.replay.MotorProgramReplay;
import java.time.Duration;
import java.util.Set;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.ingame.CraftingScreen;
import net.minecraft.client.gui.screen.ingame.InventoryScreen;
import net.minecraft.client.gui.screen.ingame.RecipeBookScreen;
import net.minecraft.client.gui.screen.recipebook.RecipeResultCollection;
import net.minecraft.item.ItemStack;
import net.minecraft.recipe.NetworkRecipeId;
import net.minecraft.recipe.RecipeDisplayEntry;
import net.minecraft.recipe.RecipeFinder;
import net.minecraft.recipe.display.ShapedCraftingRecipeDisplay;
import net.minecraft.recipe.display.ShapelessCraftingRecipeDisplay;
import net.minecraft.recipe.display.SlotDisplayContexts;
import net.minecraft.registry.Registries;
import net.minecraft.screen.AbstractCraftingScreenHandler;
import net.minecraft.screen.slot.Slot;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Compatibility implementation for legacy !craftRecipe(item, recipeApplications). */
public final class NativeCraftingTask {
    /** Safety owns the motor this tick; task deadlines must not consume its time. */
    public synchronized void pauseForSafety(long elapsedNanos) {
        if (startedNanos > 0) startedNanos += Math.max(0L, elapsedNanos);
        if (phaseStartedNanos > 0) phaseStartedNanos += Math.max(0L, elapsedNanos);
    }

    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/craft_recipe");
    private static final long TASK_TIMEOUT = Duration.ofMinutes(3).toNanos();
    private static final long SCREEN_TIMEOUT = Duration.ofSeconds(12).toNanos();
    private static final long UTILITY_OPEN_TIMEOUT = Duration.ofSeconds(45).toNanos();
    private static final double TABLE_ARRIVAL_RADIUS = 0.12;

    private String item = "";
    private int requestedApplications;
    private int completedApplications;
    private int inventoryBefore;
    private int inventoryObserved;
    private int expectedOutputPerCraft;
    private String state = "idle";
    private String phase = "idle";
    private String reason = "";
    private long startedNanos;
    private long phaseStartedNanos;
    private boolean statusChanged;
    private RecipeChoice recipe;
    private BlockPos tableTarget;
    private NativeTargeting.InteractionStance tableStance;
    private BlockPos placedTableTarget;
    private boolean craftingTableInteractionStarted;

    public synchronized void start(
        String itemIdentifier,
        int applications,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus
    ) {
        validateApplications(applications);
        String normalized = stripNamespace(itemIdentifier);
        if (normalized.isBlank()) throw new IllegalArgumentException("recipe item is required");
        planner.cancel("craft_recipe_started");
        replay.cancel(bus, planner, "craft_recipe_started");
        bus.release(MotorSource.AUTONOMOUS);
        item = normalized;
        requestedApplications = applications;
        completedApplications = 0;
        inventoryBefore = 0;
        inventoryObserved = 0;
        expectedOutputPerCraft = 0;
        reason = "";
        recipe = null;
        tableTarget = null;
        tableStance = null;
        placedTableTarget = null;
        craftingTableInteractionStarted = false;
        state = "running";
        startedNanos = System.nanoTime();
        setPhase("resolving_recipe", startedNanos);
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
            fail(client, planner, replay, bus, "CRAFT_TASK_TIMEOUT", nowNanos);
            return;
        }
        switch (phase) {
            case "resolving_recipe" -> resolveRecipe(client, planner, replay, bus, nowNanos);
            case "placing_crafting_table" -> monitorTablePlacement(client, planner, replay, bus, nowNanos);
            case "finding_crafting_table" -> findCraftingTable(client, planner, replay, bus, nowNanos);
            case "navigating_to_crafting_table" -> navigateToTable(client, planner, replay, bus, nowNanos);
            case "opening_crafting_table" -> openCraftingTable(client, planner, replay, bus, nowNanos);
            case "opening_inventory" -> openInventory(client, planner, replay, bus, nowNanos);
            case "selecting_recipe" -> selectRecipe(client, planner, replay, bus, nowNanos);
            case "waiting_for_output" -> takeOutput(client, planner, replay, bus, nowNanos);
            case "verifying_output" -> verifyOutput(client, planner, replay, bus, nowNanos);
            case "closing_screen" -> closeScreen(client, planner, replay, bus, nowNanos);
            default -> fail(client, planner, replay, bus, "INVALID_CRAFT_PHASE", nowNanos);
        }
    }

    private void resolveRecipe(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        recipe = findRecipe(client, item);
        if (recipe == null) {
            fail(client, planner, replay, bus, "RECIPE_NOT_CRAFTABLE", nowNanos);
            return;
        }
        expectedOutputPerCraft = recipe.outputCount();
        inventoryBefore = countItem(client, item);
        inventoryObserved = inventoryBefore;
        if (recipe.requiresTable()) {
            // A preceding strict symbolic node may already have placed and
            // opened the starter-pack table. Preserve that performed action
            // instead of closing/reopening the same utility screen.
            setPhase(client.currentScreen instanceof CraftingScreen
                ? "selecting_recipe"
                : "finding_crafting_table", nowNanos);
        } else {
            setPhase("opening_inventory", nowNanos);
        }
    }

    private void findCraftingTable(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        // Inventory ownership is stronger and cheaper evidence than a world
        // scan. Place Andy's table locally before considering distant tables.
        if (shouldPlaceOwnedTableBeforeWorldSearch(countItem(client, "crafting_table"))) {
            try {
                NativeCommandPrograms.PlacementProgram placement = NativeCommandPrograms.placeNearPlayer(
                    client,
                    "crafting_table",
                    "native craftRecipe auto-place inventory crafting_table"
                );
                placedTableTarget = placement.target();
                replay.load(placement.program());
                replay.start(bus);
                setPhase("placing_crafting_table", nowNanos);
            } catch (RuntimeException error) {
                fail(client, planner, replay, bus, error.getMessage(), nowNanos);
            }
            return;
        }
        NativeTargeting.InteractionTarget found = NativeTargeting.firstPlannerReachable(
            client,
            planner,
            NativeTargeting.findBlockCandidates(client, Set.of("crafting_table"), 16, 8, 12, Set.of())
        ).orElse(null);
        if (planner.planningPending()) return;
        if (found == null) {
            fail(client, planner, replay, bus, "CRAFTING_TABLE_REQUIRED", nowNanos);
            return;
        }
        tableTarget = found.block();
        tableStance = found.stance();
        craftingTableInteractionStarted = false;
        planner.goTo(Vec3d.ofBottomCenter(tableStance.feet()), MotorSource.AUTONOMOUS, TABLE_ARRIVAL_RADIUS);
        setPhase("navigating_to_crafting_table", nowNanos);
    }

    private void monitorTablePlacement(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String replayState = replay.status().get("state").getAsString();
        if ("succeeded".equals(replayState)) {
            setPhase("finding_crafting_table", nowNanos);
        } else if ("failed".equals(replayState) || "interrupted".equals(replayState)) {
            String replayReason = replay.status().has("reason") ? replay.status().get("reason").getAsString() : "unknown";
            fail(client, planner, replay, bus, "CRAFTING_TABLE_PLACEMENT_FAILED:" + replayReason, nowNanos);
        }
    }

    private void navigateToTable(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().get("state").getAsString();
        if ("succeeded".equals(plannerState)) {
            planner.cancel("crafting_table_stance_reached");
            setPhase("opening_crafting_table", nowNanos);
        } else if ("failed".equals(plannerState) || nowNanos - phaseStartedNanos > SCREEN_TIMEOUT * 3) {
            fail(client, planner, replay, bus, "CRAFTING_TABLE_NAVIGATION_FAILED", nowNanos);
        }
    }

    private void openCraftingTable(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (client.currentScreen instanceof CraftingScreen) {
            replay.cancel(bus, planner, "crafting_table_screen_opened");
            bus.release(MotorSource.AUTONOMOUS);
            setPhase("selecting_recipe", nowNanos);
            return;
        }
        if (nowNanos - phaseStartedNanos > UTILITY_OPEN_TIMEOUT) {
            fail(client, planner, replay, bus, "CRAFTING_TABLE_SCREEN_TIMEOUT", nowNanos);
            return;
        }
        String replayState = replay.status().get("state").getAsString();
        if (!craftingTableInteractionStarted) {
            // Load this task's own replay before interpreting status. The
            // shared replay may still say "interrupted" from the furnace
            // screen that immediately preceded crafting.
            replay.load(NativeCommandPrograms.useBlock(
                tableTarget,
                "native craftRecipe open crafting_table"
            ));
            replay.start(bus);
            craftingTableInteractionStarted = true;
            return;
        }
        if (shouldRejectCraftingTableReplay(craftingTableInteractionStarted, replayState)) {
            String replayReason = replay.status().has("reason")
                ? replay.status().get("reason").getAsString()
                : "unknown";
            fail(client, planner, replay, bus, "CRAFTING_TABLE_INTERACTION_FAILED:" + replayReason, nowNanos);
            return;
        }
    }

    private void openInventory(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (client.currentScreen instanceof InventoryScreen) {
            setPhase("selecting_recipe", nowNanos);
            return;
        }
        if (client.currentScreen != null) {
            fail(client, planner, replay, bus, "SCREEN_CONFLICT", nowNanos);
            return;
        }
        if (nowNanos - phaseStartedNanos > SCREEN_TIMEOUT) {
            fail(client, planner, replay, bus, "INVENTORY_SCREEN_TIMEOUT", nowNanos);
            return;
        }
        NativeGuiInput.pressKeyBinding(client.options.inventoryKey);
    }

    private void selectRecipe(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        RecipeBookScreen<?> screen = recipeScreen(client);
        if (screen == null) {
            fail(client, planner, replay, bus, "CRAFTING_SCREEN_CLOSED", nowNanos);
            return;
        }
        client.interactionManager.clickRecipe(screen.getScreenHandler().syncId, recipe.id(), false);
        setPhase("waiting_for_output", nowNanos);
    }

    private void takeOutput(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        RecipeBookScreen<?> screen = recipeScreen(client);
        if (screen == null) {
            fail(client, planner, replay, bus, "CRAFTING_SCREEN_CLOSED", nowNanos);
            return;
        }
        if (!(screen.getScreenHandler() instanceof AbstractCraftingScreenHandler craftingHandler)) {
            fail(client, planner, replay, bus, "NOT_A_CRAFTING_HANDLER", nowNanos);
            return;
        }
        Slot output = craftingHandler.getOutputSlot();
        if (!output.hasStack()) {
            if (nowNanos - phaseStartedNanos > SCREEN_TIMEOUT) {
                fail(client, planner, replay, bus, "CRAFT_OUTPUT_NOT_AVAILABLE", nowNanos);
            }
            return;
        }
        String outputItem = Registries.ITEM.getId(output.getStack().getItem()).getPath();
        if (!item.equals(outputItem)) {
            fail(client, planner, replay, bus, "UNEXPECTED_CRAFT_OUTPUT:" + outputItem, nowNanos);
            return;
        }
        // clickRecipe(..., false) fills exactly one recipe application. Shift+LMB on
        // that result is the ordinary GUI path for moving the single output stack into
        // inventory without leaving a cursor-held stack behind.
        NativeGuiInput.clickSlot(screen, output, true);
        setPhase("verifying_output", nowNanos);
    }

    private void verifyOutput(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        inventoryObserved = countItem(client, item);
        int expectedMinimum = inventoryBefore + (completedApplications + 1) * expectedOutputPerCraft;
        if (inventoryObserved < expectedMinimum) {
            if (nowNanos - phaseStartedNanos > SCREEN_TIMEOUT) {
                fail(client, planner, replay, bus, "CRAFT_INVENTORY_DELTA_NOT_CONFIRMED", nowNanos);
            }
            return;
        }
        completedApplications++;
        if (completedApplications >= requestedApplications) {
            setPhase("closing_screen", nowNanos);
        } else {
            setPhase("selecting_recipe", nowNanos);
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
        planner.cancel("craft_recipe_complete");
        bus.release(MotorSource.AUTONOMOUS);
        state = "succeeded";
        reason = "requested_recipe_applications_crafted";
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
        if (client.currentScreen != null) NativeGuiInput.pressEscape(client.currentScreen);
        planner.cancel(why);
        replay.cancel(bus, planner, why);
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
        if (client.currentScreen != null) NativeGuiInput.pressEscape(client.currentScreen);
        planner.cancel(why);
        replay.cancel(bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "failed";
        reason = why == null || why.isBlank() ? "CRAFT_FAILED" : why;
        setPhase("failed", nowNanos);
    }

    private RecipeChoice findRecipe(MinecraftClient client, String requestedItem) {
        RecipeFinder finder = new RecipeFinder();
        client.player.getInventory().populateRecipeFinder(finder);
        var context = SlotDisplayContexts.createParameters(client.world);
        RecipeChoice firstMatching = null;
        for (RecipeResultCollection collection : client.player.getRecipeBook().getOrderedResults()) {
            for (RecipeDisplayEntry entry : collection.getAllRecipes()) {
                boolean crafting = entry.display() instanceof ShapedCraftingRecipeDisplay
                    || entry.display() instanceof ShapelessCraftingRecipeDisplay;
                if (!crafting) continue;
                ItemStack output = entry.display().result().getFirst(context);
                if (output.isEmpty() || !Registries.ITEM.getId(output.getItem()).getPath().equals(requestedItem)) continue;
                RecipeChoice candidate = new RecipeChoice(
                    entry.id(),
                    requiresTable(entry),
                    Math.max(1, output.getCount())
                );
                if (firstMatching == null) firstMatching = candidate;
                if (entry.isCraftable(finder)) return candidate;
            }
        }
        return firstMatching != null && completedApplications > 0 ? firstMatching : null;
    }

    private static boolean requiresTable(RecipeDisplayEntry entry) {
        if (entry.display() instanceof ShapedCraftingRecipeDisplay shaped) {
            return shaped.width() > 2 || shaped.height() > 2;
        }
        if (entry.display() instanceof ShapelessCraftingRecipeDisplay shapeless) {
            return shapeless.ingredients().size() > 4;
        }
        return true;
    }

    private static RecipeBookScreen<?> recipeScreen(MinecraftClient client) {
        return client.currentScreen instanceof RecipeBookScreen<?> screen ? screen : null;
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
            "craft_recipe state={} phase={} item={} applications={}/{} reason={}",
            state,
            phase,
            item,
            completedApplications,
            requestedApplications,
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
        result.addProperty("task", "craft_recipe");
        result.addProperty("state", state);
        result.addProperty("phase", phase);
        result.addProperty("reason", reason);
        result.addProperty("item", item);
        result.addProperty("requested", requestedApplications);
        result.addProperty("crafted", completedApplications);
        result.addProperty("inventory_before", inventoryBefore);
        result.addProperty("inventory_observed", inventoryObserved);
        result.addProperty("output_per_craft", expectedOutputPerCraft);
        if (recipe != null) result.addProperty("recipe_id", recipe.id().toString());
        if (tableTarget != null) result.add("target", coordinate(tableTarget));
        if (placedTableTarget != null) result.add("placed_table_target", coordinate(placedTableTarget));
        return result;
    }

    public static void validateApplications(int applications) {
        if (applications < 1 || applications > 64) {
            throw new IllegalArgumentException("craft recipe count must be between 1 and 64");
        }
    }

    static boolean shouldPlaceOwnedTableBeforeWorldSearch(int inventoryCount) {
        return inventoryCount > 0;
    }

    static boolean shouldRejectCraftingTableReplay(boolean interactionStarted, String replayState) {
        return interactionStarted
            && ("failed".equals(replayState) || "interrupted".equals(replayState));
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

    private record RecipeChoice(NetworkRecipeId id, boolean requiresTable, int outputCount) {
    }
}
