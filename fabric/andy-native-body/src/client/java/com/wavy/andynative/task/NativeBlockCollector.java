package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.replay.MotorProgramReplay;
import java.time.Duration;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import net.minecraft.block.Block;
import net.minecraft.client.MinecraftClient;
import net.minecraft.entity.ItemEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Compatibility implementation for legacy !collectBlocks(type, count). */
public final class NativeBlockCollector {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/collect_blocks");
    private static final int SEARCH_RADIUS = 48;
    private static final int SEARCH_VERTICAL_RADIUS = 24;
    private static final long BREAK_TIMEOUT = Duration.ofMinutes(5).toNanos();
    private static final long PICKUP_TIMEOUT = Duration.ofSeconds(12).toNanos();
    private static final long DROP_SETTLE_GRACE = Duration.ofMillis(750).toNanos();
    private static final long DROP_FALLBACK_DELAY = Duration.ofSeconds(2).toNanos();
    private static final long DROP_RELOCATE_DELAY = Duration.ofMillis(750).toNanos();
    private static final int DROP_ENTITY_HORIZONTAL_RADIUS = 8;
    private static final int DROP_ENTITY_VERTICAL_RADIUS = 16;
    private static final int DROP_FALLBACK_DEPTH = 12;

    private String requestedBlock = "";
    private String selectedLogType = "";
    private String selectedPlankType = "";
    private Set<String> acceptedBlocks = Set.of();
    private Set<String> acceptedDrops = Set.of();
    private String state = "idle";
    private String phase = "idle";
    private String reason = "";
    private int requested;
    private int collected;
    private int inventoryBefore;
    private int inventoryObserved;
    private BlockPos target;
    private Block originalBlock;
    private List<NativeTargeting.InteractionTarget> searchCandidates = List.of();
    private int searchCandidateIndex;
    private int routeRejected;
    private String lastRouteProbe = "";
    private Map<UUID, Integer> preBreakDropEntities = Map.of();
    private UUID trackedDropUuid;
    private Vec3d trackedDropPosition;
    private String trackedDropItem = "";
    private int trackedDropCount;
    private boolean trackedDropOnGround;
    private String pickupStrategy = "";
    private int pickupRetargets;
    private long pickupStartedNanos;
    private long phaseStartedNanos;
    private boolean statusChanged;

    public synchronized void start(
        String blockIdentifier,
        int count,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus
    ) {
        validateRequestedCount(count);
        String normalized = stripNamespace(blockIdentifier);
        if (normalized.isBlank()) throw new IllegalArgumentException("block type is required");
        planner.cancel("collect_blocks_started");
        replay.cancel(bus, planner, "collect_blocks_started");
        bus.release(MotorSource.AUTONOMOUS);
        requestedBlock = normalized;
        selectedLogType = "";
        selectedPlankType = "";
        acceptedBlocks = isAnyLog(normalized) ? Set.of() : acceptedBlockPaths(normalized);
        acceptedDrops = isAnyLog(normalized) ? Set.of() : acceptedDropPaths(normalized);
        requested = count;
        collected = 0;
        inventoryBefore = 0;
        inventoryObserved = 0;
        target = null;
        originalBlock = null;
        searchCandidates = List.of();
        searchCandidateIndex = 0;
        routeRejected = 0;
        lastRouteProbe = "";
        resetPickupTracking();
        reason = "";
        state = "running";
        setPhase("searching", System.nanoTime());
    }

    public synchronized void tick(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) {
            fail(planner, replay, bus, "BODY_NOT_IN_WORLD", nowNanos);
            return;
        }
        switch (phase) {
            case "searching" -> search(client, planner, replay, bus, nowNanos);
            case "breaking" -> monitorBreak(client, planner, replay, bus, nowNanos);
            case "locating_drop" -> locateDrop(client, planner, replay, bus, nowNanos);
            case "collecting_drop" -> collectDrop(client, planner, replay, bus, nowNanos);
            default -> fail(planner, replay, bus, "INVALID_TASK_PHASE", nowNanos);
        }
    }

    private void search(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (searchCandidates.isEmpty() && searchCandidateIndex == 0) {
            searchCandidates = isAnyLog(requestedBlock) && selectedLogType.isBlank()
                ? NativeTargeting.findLogCandidates(
                    client, SEARCH_RADIUS, SEARCH_VERTICAL_RADIUS, 32, Set.of()
                )
                : NativeTargeting.findBlockCandidates(
                    client, acceptedBlocks, SEARCH_RADIUS, SEARCH_VERTICAL_RADIUS, 48, Set.of()
                );
        }
        if (searchCandidateIndex >= searchCandidates.size()) {
            String failure = routeRejected > 0
                ? "NO_PLANNER_REACHABLE_BLOCK_IN_SEARCH_RADIUS"
                : "NO_INTERACTABLE_BLOCK_IN_SEARCH_RADIUS";
            failWithoutReplay(failure, nowNanos);
            return;
        }
        NativeTargeting.InteractionTarget found = searchCandidates.get(searchCandidateIndex++);
        PlannerPort.RouteProbe probe = planner.probe(client, Vec3d.ofBottomCenter(found.stance().feet()));
        lastRouteProbe = probe.reason();
        if (!probe.reachable()) {
            routeRejected++;
            statusChanged = true;
            return;
        }
        target = found.block();
        originalBlock = client.world.getBlockState(target).getBlock();
        if (isAnyLog(requestedBlock) && selectedLogType.isBlank()) {
            selectedLogType = Registries.BLOCK.getId(originalBlock).getPath();
            selectedPlankType = plankTypeForLog(selectedLogType);
            if (selectedPlankType.isBlank()) {
                failWithoutReplay("UNSUPPORTED_LOG_TO_PLANK_MAPPING:" + selectedLogType, nowNanos);
                return;
            }
            // Lock the remainder of this request to one species so the collected
            // ingredients always satisfy the selected plank recipe.
            acceptedBlocks = Set.of(selectedLogType);
            acceptedDrops = Set.of(selectedLogType);
        }
        inventoryBefore = countAcceptedDrops(client);
        inventoryObserved = inventoryBefore;
        preBreakDropEntities = snapshotMatchingDropEntities(client);
        trackedDropUuid = null;
        trackedDropPosition = null;
        trackedDropItem = "";
        trackedDropCount = 0;
        trackedDropOnGround = false;
        pickupStrategy = "";
        pickupRetargets = 0;
        pickupStartedNanos = 0L;
        replay.load(NativeCommandPrograms.breakBlock(
            target,
            "!collectBlocks(\"" + requestedBlock + "\", " + requested + ")"
        ));
        replay.start(bus);
        setPhase("breaking", nowNanos);
    }

    private void monitorBreak(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (nowNanos - phaseStartedNanos > BREAK_TIMEOUT) {
            fail(planner, replay, bus, "BREAK_TIMEOUT", nowNanos);
            return;
        }
        String replayState = replay.status().get("state").getAsString();
        if ("failed".equals(replayState) || "interrupted".equals(replayState)) {
            String replayReason = replay.status().has("reason") ? replay.status().get("reason").getAsString() : "unknown";
            fail(planner, replay, bus, "BREAK_FAILED:" + replayReason, nowNanos);
            return;
        }
        if (!"succeeded".equals(replayState)) return;
        inventoryObserved = countAcceptedDrops(client);
        if (inventoryObserved > inventoryBefore) {
            confirmCollected(planner, bus, nowNanos);
            return;
        }
        pickupStartedNanos = nowNanos;
        planner.cancel("collect_blocks_locating_drop");
        bus.release(MotorSource.AUTONOMOUS);
        setPhase("locating_drop", nowNanos);
    }

    private void locateDrop(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        inventoryObserved = countAcceptedDrops(client);
        if (inventoryObserved > inventoryBefore) {
            confirmCollected(planner, bus, nowNanos);
            return;
        }
        if (pickupTimedOut(nowNanos)) {
            fail(planner, replay, bus, "PICKUP_NOT_CONFIRMED", nowNanos);
            return;
        }

        Optional<ItemEntity> observedDrop = findProducedDropEntity(client);
        if (observedDrop.isPresent()) {
            ItemEntity drop = observedDrop.get();
            observeDrop(drop);
            long locatingNanos = nowNanos - phaseStartedNanos;
            boolean sufficientlySettled = drop.isOnGround()
                || (locatingNanos >= DROP_SETTLE_GRACE && Math.abs(drop.getVelocity().y) < 0.04);
            if (sufficientlySettled || locatingNanos >= DROP_FALLBACK_DELAY) {
                Optional<BlockPos> pickupStance = NativeTargeting.findPlannerReachablePickupStance(
                    client,
                    planner,
                    drop.getEntityPos()
                );
                if (pickupStance.isPresent()) {
                    beginPickupNavigation(planner, pickupStance.get(), "item_entity", nowNanos);
                    return;
                }
            }
        }

        if (nowNanos - phaseStartedNanos >= DROP_FALLBACK_DELAY) {
            Optional<BlockPos> fallback = NativeTargeting.findPlannerReachableFallenDropStance(
                client,
                planner,
                target,
                DROP_FALLBACK_DEPTH
            );
            if (fallback.isPresent()) {
                beginPickupNavigation(planner, fallback.get(), "gravity_fallback", nowNanos);
            }
        }
    }

    private void collectDrop(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        inventoryObserved = countAcceptedDrops(client);
        if (inventoryObserved > inventoryBefore) {
            confirmCollected(planner, bus, nowNanos);
            return;
        }
        if (pickupTimedOut(nowNanos)) {
            fail(planner, replay, bus, "PICKUP_NOT_CONFIRMED", nowNanos);
            return;
        }
        findProducedDropEntity(client).ifPresent(this::observeDrop);
        String plannerState = planner.status().has("state")
            ? planner.status().get("state").getAsString()
            : "unknown";
        if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            pickupRetargets++;
            planner.cancel("collect_blocks_relocating_drop");
            bus.release(MotorSource.AUTONOMOUS);
            setPhase("locating_drop", nowNanos);
            return;
        }
        if ("succeeded".equals(plannerState) && nowNanos - phaseStartedNanos >= DROP_RELOCATE_DELAY) {
            pickupRetargets++;
            planner.cancel("collect_blocks_drop_not_at_expected_position");
            bus.release(MotorSource.AUTONOMOUS);
            setPhase("locating_drop", nowNanos);
        }
    }

    public synchronized void cancel(
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why
    ) {
        if (!"running".equals(state)) return;
        planner.cancel(why);
        replay.cancel(bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "interrupted";
        reason = why;
        setPhase("interrupted", System.nanoTime());
    }

    private int countAcceptedDrops(MinecraftClient client) {
        int count = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (!stack.isEmpty() && acceptedDrops.contains(Registries.ITEM.getId(stack.getItem()).getPath())) {
                count += stack.getCount();
            }
        }
        return count;
    }

    private Map<UUID, Integer> snapshotMatchingDropEntities(MinecraftClient client) {
        Map<UUID, Integer> result = new HashMap<>();
        for (ItemEntity item : matchingDropEntities(client)) {
            result.put(item.getUuid(), item.getStack().getCount());
        }
        return Map.copyOf(result);
    }

    private Optional<ItemEntity> findProducedDropEntity(MinecraftClient client) {
        if (target == null) return Optional.empty();
        Vec3d targetCenter = Vec3d.ofCenter(target);
        return matchingDropEntities(client).stream()
            .filter(item -> {
                Integer priorCount = preBreakDropEntities.get(item.getUuid());
                return priorCount == null || item.getStack().getCount() > priorCount;
            })
            .min(Comparator.comparingDouble(item -> item.squaredDistanceTo(targetCenter)));
    }

    private List<ItemEntity> matchingDropEntities(MinecraftClient client) {
        if (target == null || client.world == null) return List.of();
        Box search = new Box(target).expand(
            DROP_ENTITY_HORIZONTAL_RADIUS,
            DROP_ENTITY_VERTICAL_RADIUS,
            DROP_ENTITY_HORIZONTAL_RADIUS
        );
        return client.world.getEntitiesByClass(
            ItemEntity.class,
            search,
            item -> !item.isRemoved()
                && !item.getStack().isEmpty()
                && acceptedDrops.contains(Registries.ITEM.getId(item.getStack().getItem()).getPath())
        );
    }

    private void observeDrop(ItemEntity drop) {
        trackedDropUuid = drop.getUuid();
        trackedDropPosition = drop.getEntityPos();
        trackedDropItem = Registries.ITEM.getId(drop.getStack().getItem()).toString();
        trackedDropCount = drop.getStack().getCount();
        trackedDropOnGround = drop.isOnGround();
    }

    private void beginPickupNavigation(
        PlannerPort planner,
        BlockPos pickupFeet,
        String strategy,
        long nowNanos
    ) {
        pickupStrategy = strategy;
        planner.goTo(Vec3d.ofBottomCenter(pickupFeet), MotorSource.AUTONOMOUS, 0.65);
        setPhase("collecting_drop", nowNanos);
    }

    private void confirmCollected(PlannerPort planner, MotorIntentBus bus, long nowNanos) {
        collected++;
        planner.cancel("collect_blocks_drop_confirmed");
        bus.release(MotorSource.AUTONOMOUS);
        if (collected >= requested) {
            state = "succeeded";
            reason = "requested_blocks_collected";
            setPhase("succeeded", nowNanos);
            return;
        }
        target = null;
        originalBlock = null;
        searchCandidates = List.of();
        searchCandidateIndex = 0;
        resetPickupTracking();
        setPhase("searching", nowNanos);
    }

    private boolean pickupTimedOut(long nowNanos) {
        return pickupStartedNanos > 0L && nowNanos - pickupStartedNanos > PICKUP_TIMEOUT;
    }

    private void resetPickupTracking() {
        preBreakDropEntities = Map.of();
        trackedDropUuid = null;
        trackedDropPosition = null;
        trackedDropItem = "";
        trackedDropCount = 0;
        trackedDropOnGround = false;
        pickupStrategy = "";
        pickupRetargets = 0;
        pickupStartedNanos = 0L;
    }

    private void fail(
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        String why,
        long nowNanos
    ) {
        planner.cancel(why);
        replay.cancel(bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        failWithoutReplay(why, nowNanos);
    }

    private void failWithoutReplay(String why, long nowNanos) {
        state = "failed";
        reason = why;
        setPhase("failed", nowNanos);
    }

    private void setPhase(String next, long nowNanos) {
        phase = next;
        phaseStartedNanos = nowNanos;
        statusChanged = true;
        LOGGER.info(
            "collect_blocks state={} phase={} block={} collected={}/{} target={} reason={}",
            state,
            phase,
            requestedBlock,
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
        result.addProperty("task", "collect_blocks");
        result.addProperty("state", state);
        result.addProperty("phase", phase);
        result.addProperty("reason", reason);
        result.addProperty("block", requestedBlock);
        result.addProperty("requested", requested);
        result.addProperty("collected", collected);
        result.addProperty("inventory_before", inventoryBefore);
        result.addProperty("inventory_observed", inventoryObserved);
        result.addProperty("route_rejected", routeRejected);
        result.addProperty("candidate_index", searchCandidateIndex);
        result.addProperty("candidate_count", searchCandidates.size());
        result.addProperty("pickup_retargets", pickupRetargets);
        if (!pickupStrategy.isBlank()) result.addProperty("pickup_strategy", pickupStrategy);
        if (pickupStartedNanos > 0L) {
            result.addProperty(
                "pickup_elapsed_ms",
                Math.max(0L, (System.nanoTime() - pickupStartedNanos) / 1_000_000L)
            );
        }
        if (!lastRouteProbe.isBlank()) result.addProperty("last_route_probe", lastRouteProbe);
        if (!selectedLogType.isBlank()) result.addProperty("selected_log_type", selectedLogType);
        if (!selectedPlankType.isBlank()) result.addProperty("selected_plank_type", selectedPlankType);
        if (target != null) {
            JsonObject coordinate = new JsonObject();
            coordinate.addProperty("x", target.getX());
            coordinate.addProperty("y", target.getY());
            coordinate.addProperty("z", target.getZ());
            result.add("target", coordinate);
        }
        if (originalBlock != null) {
            result.addProperty("target_block", Registries.BLOCK.getId(originalBlock).toString());
        }
        if (trackedDropUuid != null && trackedDropPosition != null) {
            JsonObject drop = new JsonObject();
            drop.addProperty("uuid", trackedDropUuid.toString());
            drop.addProperty("item", trackedDropItem);
            drop.addProperty("count", trackedDropCount);
            drop.addProperty("x", trackedDropPosition.x);
            drop.addProperty("y", trackedDropPosition.y);
            drop.addProperty("z", trackedDropPosition.z);
            drop.addProperty("on_ground", trackedDropOnGround);
            result.add("drop_entity", drop);
        }
        return result;
    }

    public static void validateRequestedCount(int count) {
        if (count < 1 || count > 64) {
            throw new IllegalArgumentException("collect block count must be between 1 and 64");
        }
    }

    public static Set<String> acceptedBlockPaths(String requested) {
        String normalized = stripNamespace(requested);
        LinkedHashSet<String> result = new LinkedHashSet<>();
        result.add(normalized);
        if ("dirt".equals(normalized)) result.add("grass_block");
        if ("cobblestone".equals(normalized)) result.add("stone");
        if (normalized.endsWith("_ore") && !normalized.startsWith("deepslate_")) {
            result.add("deepslate_" + normalized);
        }
        for (String mineral : Set.of("coal", "diamond", "emerald", "iron", "gold", "copper", "lapis_lazuli", "redstone")) {
            if (mineral.equals(normalized)) {
                result.add(mineral + "_ore");
                result.add("deepslate_" + mineral + "_ore");
            }
        }
        return Set.copyOf(result);
    }

    public static boolean isAnyLog(String requested) {
        String normalized = stripNamespace(requested);
        return Set.of("any_log", "any_logs", "log", "logs").contains(normalized);
    }

    public static String plankTypeForLog(String logIdentifier) {
        String normalized = stripNamespace(logIdentifier).replaceFirst("^stripped_", "");
        if ("bamboo_block".equals(normalized)) return "bamboo_planks";
        for (String suffix : new String[] { "_log", "_wood", "_stem", "_hyphae" }) {
            if (normalized.endsWith(suffix)) {
                return normalized.substring(0, normalized.length() - suffix.length()) + "_planks";
            }
        }
        return "";
    }

    public static Set<String> acceptedDropPaths(String requested) {
        String normalized = stripNamespace(requested).replaceFirst("^deepslate_", "");
        return switch (normalized) {
            case "stone", "cobblestone" -> Set.of("cobblestone");
            case "dirt", "grass_block" -> Set.of("dirt");
            case "iron", "iron_ore" -> Set.of("raw_iron");
            case "gold", "gold_ore" -> Set.of("raw_gold");
            case "copper", "copper_ore" -> Set.of("raw_copper");
            case "coal", "coal_ore" -> Set.of("coal");
            case "diamond", "diamond_ore" -> Set.of("diamond");
            case "emerald", "emerald_ore" -> Set.of("emerald");
            case "lapis_lazuli", "lapis_lazuli_ore" -> Set.of("lapis_lazuli");
            case "redstone", "redstone_ore" -> Set.of("redstone");
            case "gravel" -> Set.of("gravel", "flint");
            default -> Set.of(normalized);
        };
    }

    private static String stripNamespace(String identifier) {
        int separator = identifier.indexOf(':');
        return (separator < 0 ? identifier : identifier.substring(separator + 1)).toLowerCase(Locale.ROOT);
    }
}
