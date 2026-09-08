package com.wavy.andynative.task;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.record.RankingDecisionLogger;
import com.wavy.andynative.replay.MotorProgramReplay;
import com.wavy.andynative.search.BlockSearch;
import com.wavy.andynative.search.BlockSearchInference;
import com.wavy.andynative.search.NativeBlockSearch;
import java.time.Duration;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import net.minecraft.block.Block;
import net.minecraft.client.MinecraftClient;
import net.minecraft.entity.ItemEntity;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.block.DoorBlock;
import net.minecraft.block.Blocks;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Compatibility implementation for legacy !collectBlocks(type, count). */
public final class NativeBlockCollector {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/collect_blocks");
    private static final BlockSearch.Options SEARCH_OPTIONS = BlockSearch.Options.defaults().withLimit(128);
    private static final long BREAK_TIMEOUT = Duration.ofMinutes(5).toNanos();
    private static final long PICKUP_TIMEOUT = Duration.ofSeconds(12).toNanos();
    private static final long DROP_SETTLE_GRACE = Duration.ofMillis(750).toNanos();
    private static final long DROP_FALLBACK_DELAY = Duration.ofSeconds(2).toNanos();
    private static final long DROP_RELOCATE_DELAY = Duration.ofMillis(750).toNanos();
    private static final long PICKUP_SEARCH_RETRY_DELAY = Duration.ofMillis(500).toNanos();
    private static final int DROP_ENTITY_HORIZONTAL_RADIUS = 8;
    private static final int DROP_ENTITY_VERTICAL_RADIUS = 16;
    private static final int DROP_FALLBACK_DEPTH = 12;
    private static final int MAX_SEARCH_PASSES_WITHOUT_COLLECTION = 2;

    private final RankingDecisionLogger rankingDecisions;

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
    private int inventoryFloor;
    private int inventoryObserved;
    private BlockPos target;
    private Block originalBlock;
    private NativeTargeting.ExcavationApproach excavationApproach;
    private final NativeBlockSearch blockSearch = new NativeBlockSearch();
    private CompletableFuture<BlockSearch.Result> pendingSearch;
    private List<BlockSearch.Candidate> searchCandidates = List.of();
    private List<BlockSearch.Candidate> allSearchCandidates = List.of();
    private final Map<BlockPos, NativeTargeting.GravelInteractionApproach> gravelApproaches = new HashMap<>();
    private final Map<String, List<BlockPos>> gravelPatchMembers = new HashMap<>();
    private int searchCandidateIndex;
    private int gravelPatchPage;
    private String activePatchId = "";
    private int selectedPatchRank;
    private boolean searchRefreshAllowed;
    private final Map<BlockPos, String> candidateOutcomes = new LinkedHashMap<>();
    private int routeRejected;
    private int searchPasses;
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
    private long nextPickupSearchNanos;
    private long phaseStartedNanos;
    private boolean statusChanged;
    private NativeTargeting.GravelInteractionApproach selectedGravelApproach;
    private BlockPos breathingAnchor;
    private int retreatAirThreshold;
    private boolean underwaterSessionActive;
    private int underwaterSessionStartCollected;
    private String underwaterSessionPatch = "";
    private final Map<String, List<Integer>> gravelSessionYields = new HashMap<>();
    private BlockPos gravelDoorStation;
    private String gravelDoorItem = "";
    private boolean gravelDoorReady;
    private String missingMaterial = "";
    private final Set<String> gravelDoorAttemptedPatches = new LinkedHashSet<>();

    public NativeBlockCollector(RankingDecisionLogger rankingDecisions) {
        this.rankingDecisions = rankingDecisions;
    }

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
        inventoryFloor = 0;
        inventoryObserved = 0;
        target = null;
        originalBlock = null;
        excavationApproach = null;
        searchCandidates = List.of();
        allSearchCandidates = List.of();
        gravelApproaches.clear();
        gravelPatchMembers.clear();
        cancelPendingSearch();
        searchCandidateIndex = 0;
        gravelPatchPage = 0;
        activePatchId = "";
        selectedPatchRank = 0;
        searchRefreshAllowed = false;
        candidateOutcomes.clear();
        routeRejected = 0;
        searchPasses = 0;
        lastRouteProbe = "";
        resetPickupTracking();
        resetDiveState();
        gravelDoorStation = null;
        gravelDoorItem = "";
        gravelDoorReady = false;
        missingMaterial = "";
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
        blockSearch.tick();
        if (shouldBeginPlannedRetreat(client)) {
            beginPlannedRetreat(client, planner, replay, bus, nowNanos);
            return;
        }
        switch (phase) {
            case "searching" -> search(client, planner, replay, bus, nowNanos);
            case "excavating_target" -> monitorTargetExcavation(client, planner, replay, bus, nowNanos);
            case "breaking" -> monitorBreak(client, planner, replay, bus, nowNanos);
            case "locating_drop" -> locateDrop(client, planner, replay, bus, nowNanos);
            case "collecting_drop" -> collectDrop(client, planner, replay, bus, nowNanos);
            case "retreating_to_air" -> monitorPlannedRetreat(client, planner, replay, bus, nowNanos);
            case "recovering_air" -> monitorAirRecovery(client, planner, bus, nowNanos);
            case "placing_gravel_door" -> monitorGravelDoorPlacement(client, planner, replay, bus, nowNanos);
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
            if (pendingSearch == null) {
                BlockSearch.Target searchTarget = BlockSearch.Target.of(requestedBlock, acceptedBlocks);
                pendingSearch = blockSearch.findCandidates(
                    searchTarget,
                    NativeBlockSearch.context(client),
                    SEARCH_OPTIONS
                );
                statusChanged = true;
                return;
            }
            if (!pendingSearch.isDone()) return;
            BlockSearch.Result result;
            try {
                result = pendingSearch.join();
            } catch (CompletionException error) {
                pendingSearch = null;
                refreshSearchCandidates();
                return;
            }
            pendingSearch = null;
            allSearchCandidates = BlockSearchInference.preferPatch(result.candidates(), activePatchId);
            gravelPatchMembers.clear();
            for (BlockSearch.Patch patch : result.patches()) {
                gravelPatchMembers.put(patch.id(), patch.members());
            }
            prepareCandidatePage(client);
            if ("not_found_local".equals(result.status())) {
                if (searchPassExhausted(++searchPasses)) {
                    fail(planner, replay, bus, "BLOCK_NOT_FOUND_LOCAL", nowNanos);
                    return;
                }
                refreshSearchCandidates();
                return;
            }
        }
        if (searchCandidateIndex >= searchCandidates.size()) {
            // Give a changing terrain snapshot one bounded rescan, then report
            // a terminal resource-search failure instead of spinning forever.
            if (!advanceCandidatePageOrRefresh(client)) {
                if (searchPassExhausted(++searchPasses)) {
                    fail(planner, replay, bus, "NO_REACHABLE_BLOCK_CANDIDATE", nowNanos);
                    return;
                }
                refreshSearchCandidates();
            }
            return;
        }
        BlockSearch.Candidate candidate = searchCandidates.get(searchCandidateIndex++);
        if (!isPatchFrontier(candidate)) {
            candidateOutcomes.put(candidate.coord(), "DEFERRED_PATCH_INTERIOR");
            statusChanged = true;
            return;
        }
        BlockPos candidatePosition = candidate.coord();
        Block candidateBlock = client.world.getBlockState(candidatePosition).getBlock();
        String candidatePath = Registries.BLOCK.getId(candidateBlock).getPath();
        if (!currentlyAccepted(client, candidatePosition, candidatePath)) {
            candidateOutcomes.put(
                candidatePosition,
                "REJECTED_NOT_ACCEPTED_CURRENT_STATE:" + candidatePath
            );
            statusChanged = true;
            return;
        }
        NativeTargeting.GravelInteractionApproach gravelApproach = isGravelRequest()
            ? gravelApproaches.computeIfAbsent(
                candidatePosition,
                ignored -> NativeTargeting.findGravelInteractionApproach(client, candidatePosition).orElse(null)
            )
            : null;
        Optional<NativeTargeting.InteractionStance> stance = isGravelRequest()
            ? Optional.ofNullable(gravelApproach).map(NativeTargeting.GravelInteractionApproach::stance)
            : NativeTargeting.findInteractionStance(client, candidatePosition);
        if (stance.isEmpty()) {
            String candidatePatchId = candidate.metadata().getOrDefault("patch_id", "");
            Set<BlockPos> preservedTargets = acceptedCandidatePositions(client, candidatePatchId);
            Optional<NativeTargeting.ExcavationApproach> excavation =
                NativeTargeting.findExcavationApproach(
                    client,
                    planner,
                    candidatePosition,
                    preservedTargets
                );
            if (excavation.isEmpty()) {
                candidateOutcomes.put(candidatePosition, "DEFERRED_EXCAVATION_ROUTE_UNAVAILABLE");
                routeRejected++;
                statusChanged = true;
                return;
            }
            selectPatch(candidate);
            target = candidatePosition.toImmutable();
            originalBlock = candidateBlock;
            if (!lockLogSpeciesIfNeeded(nowNanos)) return;
            excavationApproach = excavation.get();
            lastRouteProbe = excavationApproach.probe().reason();
            candidateOutcomes.put(candidatePosition, "SELECTED_BURIED_EXCAVATION");
            rankingDecisions.recordDecision(
                client.world.getTime(),
                requestedBlock,
                requested,
                collected,
                client.player.getBlockPos(),
                searchCandidates,
                searchCandidateIndex - 1,
                excavationApproach.stance(),
                candidateOutcomes
            );
            planner.goToPreserving(
                Vec3d.ofBottomCenter(excavationApproach.stance().feet()),
                MotorSource.AUTONOMOUS,
                0.18,
                excavationApproach.preservedTargets()
            );
            setPhase("excavating_target", nowNanos);
            return;
        }
        NativeTargeting.InteractionTarget found = new NativeTargeting.InteractionTarget(
            candidatePosition,
            stance.get()
        );
        PlannerPort.RouteProbe probe = planner.probe(client, Vec3d.ofBottomCenter(found.stance().feet()));
        lastRouteProbe = probe.reason();
        if (!probe.reachable()) {
            candidateOutcomes.put(candidatePosition, "REJECTED_ROUTE:" + probe.reason());
            routeRejected++;
            statusChanged = true;
            return;
        }
        selectPatch(candidate);
        target = found.block();
        originalBlock = client.world.getBlockState(target).getBlock();
        selectedGravelApproach = gravelApproach;
        if (!lockLogSpeciesIfNeeded(nowNanos)) return;
        rankingDecisions.recordDecision(
            client.world.getTime(),
            requestedBlock,
            requested,
            collected,
            client.player.getBlockPos(),
            searchCandidates,
            searchCandidateIndex - 1,
            found.stance(),
            candidateOutcomes
        );
        if (isGravelRequest() && gravelApproach != null && gravelApproach.submerged()) {
            if (shouldEscalateToDoor(activePatchId)
                && !gravelDoorReady
                && !gravelDoorAttemptedPatches.contains(activePatchId)) {
                if (beginGravelDoorPlacement(client, planner, replay, bus, nowNanos)) return;
            }
            prepareUnderwaterSession(client);
        }
        beginTargetBreak(client, replay, bus, nowNanos);
    }

    private void monitorTargetExcavation(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().has("state")
            ? planner.status().get("state").getAsString()
            : "unknown";
        if ("succeeded".equals(plannerState)) {
            planner.cancel("buried_target_exposed");
            if (target == null || !currentlyAccepted(
                client,
                target,
                Registries.BLOCK.getId(client.world.getBlockState(target).getBlock()).getPath()
            )) {
                resetTargetForRetry(nowNanos);
                return;
            }
            if (isGravelRequest()) {
                selectedGravelApproach = NativeTargeting.findGravelInteractionApproach(client, target)
                    .orElse(null);
                if (selectedGravelApproach != null && selectedGravelApproach.submerged()) {
                    if (shouldEscalateToDoor(activePatchId)
                        && !gravelDoorReady
                        && !gravelDoorAttemptedPatches.contains(activePatchId)
                        && beginGravelDoorPlacement(client, planner, replay, bus, nowNanos)) return;
                    prepareUnderwaterSession(client);
                }
            }
            beginTargetBreak(client, replay, bus, nowNanos);
        } else if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            if (target != null) candidateOutcomes.put(target, "DEFERRED_EXCAVATION_ROUTE_FAILED");
            routeRejected++;
            resetTargetForRetry(nowNanos);
        }
    }

    private void beginTargetBreak(
        MinecraftClient client,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        inventoryBefore = countAcceptedDrops(client);
        inventoryFloor = inventoryBefore;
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
        replay.load(selectedGravelApproach == null
            ? NativeCommandPrograms.breakBlock(
                target,
                "!collectBlocks(\"" + requestedBlock + "\", " + requested + ")"
            )
            : NativeCommandPrograms.breakBlock(
                target,
                selectedGravelApproach.stance(),
                selectedGravelApproach.submerged(),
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
            replay.cancel(bus, planner, "BREAK_TIMEOUT_RETRY");
            bus.release(MotorSource.AUTONOMOUS);
            resetTargetForRetry(nowNanos);
            return;
        }
        String replayState = replay.status().get("state").getAsString();
        if ("failed".equals(replayState) || "interrupted".equals(replayState)) {
            String replayReason = replay.status().has("reason") ? replay.status().get("reason").getAsString() : "unknown";
            replay.cancel(bus, planner, "BREAK_RETRY:" + replayReason);
            bus.release(MotorSource.AUTONOMOUS);
            if (target != null) candidateOutcomes.put(target, "DEFERRED_BREAK_FAILED:" + replayReason);
            resetTargetForRetry(nowNanos);
            return;
        }
        if (!"succeeded".equals(replayState)) return;
        inventoryObserved = countAcceptedDrops(client);
        inventoryFloor = Math.min(inventoryFloor, inventoryObserved);
        if (pickupInventoryEvidence(inventoryBefore, inventoryFloor, inventoryObserved, trackedDropUuid != null)) {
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
        inventoryFloor = Math.min(inventoryFloor, inventoryObserved);
        if (pickupInventoryEvidence(inventoryBefore, inventoryFloor, inventoryObserved, trackedDropUuid != null)) {
            confirmCollected(planner, bus, nowNanos);
            return;
        }
        if (pickupTimedOut(nowNanos)) {
            fail(
                planner,
                replay,
                bus,
                "NO_PLANNER_REACHABLE_PICKUP_STANCE",
                nowNanos
            );
            return;
        }

        Optional<ItemEntity> observedDrop = findProducedDropEntity(client);
        if (observedDrop.isPresent()) {
            ItemEntity drop = observedDrop.get();
            BlockPos previousDropVoxel = trackedDropPosition == null
                ? null
                : BlockPos.ofFloored(trackedDropPosition);
            observeDrop(drop);
            if (previousDropVoxel == null || !previousDropVoxel.equals(BlockPos.ofFloored(trackedDropPosition))) {
                nextPickupSearchNanos = 0L;
            }
            long locatingNanos = nowNanos - phaseStartedNanos;
            boolean sufficientlySettled = drop.isOnGround()
                || (locatingNanos >= DROP_SETTLE_GRACE && Math.abs(drop.getVelocity().y) < 0.04);
            if (sufficientlySettled || locatingNanos >= DROP_FALLBACK_DELAY) {
                if (nowNanos < nextPickupSearchNanos) return;
                nextPickupSearchNanos = nowNanos + PICKUP_SEARCH_RETRY_DELAY;
                boolean recovery = pickupStartedNanos > 0L
                    && nowNanos - pickupStartedNanos >= DROP_FALLBACK_DELAY;
                Optional<BlockPos> pickupStance = NativeTargeting.findPlannerReachablePickupStance(
                    client,
                    planner,
                    drop.getEntityPos(),
                    recovery
                );
                if (pickupStance.isPresent()) {
                    beginPickupNavigation(
                        planner,
                        pickupStance.get(),
                        recovery ? "item_entity_recovery" : "item_entity",
                        nowNanos
                    );
                    return;
                }
            }
            // A live entity position is more reliable than terrain-only gravity
            // inference. Wait for it to settle or retry its pickup region later
            // instead of performing a second route search during the same tick.
            return;
        }

        if (nowNanos - phaseStartedNanos >= DROP_FALLBACK_DELAY) {
            if (nowNanos < nextPickupSearchNanos) return;
            nextPickupSearchNanos = nowNanos + PICKUP_SEARCH_RETRY_DELAY;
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
        inventoryFloor = Math.min(inventoryFloor, inventoryObserved);
        if (pickupInventoryEvidence(inventoryBefore, inventoryFloor, inventoryObserved, trackedDropUuid != null)) {
            confirmCollected(planner, bus, nowNanos);
            return;
        }
        if (pickupTimedOut(nowNanos)) {
            fail(
                planner,
                replay,
                bus,
                "PICKUP_DEADLINE_EXCEEDED",
                nowNanos
            );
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
        cancelPendingSearch();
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
        if (target != null) {
            if (BlockSearch.Target.of(requestedBlock, acceptedBlocks).family() == BlockSearch.Family.GRAVEL) {
                // Falling gravel invalidates cached topology; rescan rather than inferring a static frontier.
                selectedPatchRank = 0;
                refreshSearchCandidates();
            } else {
                searchCandidates = BlockSearchInference.afterSuccessfulBreak(
                    SEARCH_OPTIONS,
                    searchCandidates,
                    target,
                    activePatchId
                );
                searchCandidateIndex = 0;
                candidateOutcomes.clear();
            }
        }
        searchRefreshAllowed = true;
        searchPasses = 0;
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
        excavationApproach = null;
        selectedGravelApproach = null;
        resetPickupTracking();
        setPhase("searching", nowNanos);
    }

    private boolean lockLogSpeciesIfNeeded(long nowNanos) {
        if (!isAnyLog(requestedBlock) || !selectedLogType.isBlank()) return true;
        selectedLogType = Registries.BLOCK.getId(originalBlock).getPath();
        selectedPlankType = plankTypeForLog(selectedLogType);
        if (selectedPlankType.isBlank()) {
            failWithoutReplay("UNSUPPORTED_LOG_TO_PLANK_MAPPING:" + selectedLogType, nowNanos);
            return false;
        }
        acceptedBlocks = Set.of(selectedLogType);
        acceptedDrops = Set.of(selectedLogType);
        return true;
    }

    private Set<BlockPos> acceptedCandidatePositions(MinecraftClient client, String patchId) {
        LinkedHashSet<BlockPos> preserved = new LinkedHashSet<>();
        for (BlockSearch.Candidate candidate : searchCandidates) {
            if (!patchId.equals(candidate.metadata().getOrDefault("patch_id", ""))) continue;
            BlockPos pos = candidate.coord();
            String path = Registries.BLOCK.getId(client.world.getBlockState(pos).getBlock()).getPath();
            if (currentlyAccepted(client, pos, path)) preserved.add(pos.toImmutable());
        }
        if (target != null) preserved.add(target.toImmutable());
        return Set.copyOf(preserved);
    }

    private void refreshSearchCandidates() {
        searchCandidates = List.of();
        allSearchCandidates = List.of();
        gravelApproaches.clear();
        gravelPatchMembers.clear();
        searchCandidateIndex = 0;
        gravelPatchPage = 0;
        searchRefreshAllowed = false;
        candidateOutcomes.clear();
        statusChanged = true;
    }

    private void selectPatch(BlockSearch.Candidate candidate) {
        activePatchId = candidate.metadata().getOrDefault("patch_id", "");
        selectedPatchRank = integerMetadata(candidate, "patch_rank");
    }

    private static boolean isPatchFrontier(BlockSearch.Candidate candidate) {
        return !"false".equals(candidate.metadata().get("patch_frontier"));
    }

    private static int integerMetadata(BlockSearch.Candidate candidate, String key) {
        try {
            return Integer.parseInt(candidate.metadata().getOrDefault(key, "0"));
        } catch (NumberFormatException ignored) {
            return 0;
        }
    }

    private void resetTargetForRetry(long nowNanos) {
        target = null;
        originalBlock = null;
        excavationApproach = null;
        selectedGravelApproach = null;
        resetPickupTracking();
        if (searchCandidateIndex >= searchCandidates.size()) refreshSearchCandidates();
        setPhase("searching", nowNanos);
    }

    private boolean isGravelRequest() {
        return BlockSearch.Target.of(requestedBlock, acceptedBlocks).family() == BlockSearch.Family.GRAVEL;
    }

    private void prepareCandidatePage(MinecraftClient client) {
        if (!isGravelRequest()) {
            searchCandidates = allSearchCandidates;
            searchCandidateIndex = 0;
            return;
        }
        gravelApproaches.clear();
        List<BlockSearch.Candidate> page = GravelCollectionPolicy.shortlist(
            allSearchCandidates,
            gravelPatchPage
        );
        // The shortlist is deliberately stance-ranked before any expensive
        // route probe: every breathable raycast wins over every submerged one.
        for (BlockSearch.Candidate candidate : page) {
            Optional<NativeTargeting.GravelInteractionApproach> approach =
                NativeTargeting.findGravelInteractionApproach(client, candidate.coord());
            if (approach.isPresent()) {
                gravelApproaches.put(candidate.coord(), approach.get());
                candidateOutcomes.put(
                    candidate.coord(),
                    approach.get().submerged()
                        ? "GRAVEL_STANCE_SUBMERGED_FALLBACK"
                        : "GRAVEL_STANCE_NON_SUBMERGED_PREFERRED"
                );
            } else {
                candidateOutcomes.put(candidate.coord(), "GRAVEL_STANCE_NO_DIRECT_RAYCAST");
            }
        }
        searchCandidates = page.stream().sorted(Comparator
            .comparingInt((BlockSearch.Candidate candidate) -> {
                NativeTargeting.GravelInteractionApproach approach = gravelApproaches.get(candidate.coord());
                if (approach == null) return 2;
                return approach.submerged() ? 1 : 0;
            })
            .thenComparingInt(candidate -> integerMetadata(candidate, "patch_rank"))
            .thenComparingInt(candidate -> integerMetadata(candidate, "frontier_rank")))
            .toList();
        searchCandidateIndex = 0;
        statusChanged = true;
    }

    private boolean advanceCandidatePageOrRefresh(MinecraftClient client) {
        if (isGravelRequest()
            && GravelCollectionPolicy.hasNextPage(allSearchCandidates, gravelPatchPage)) {
            gravelPatchPage++;
            prepareCandidatePage(client);
            return true;
        }
        return false;
    }

    static boolean searchPassExhausted(int completedPasses) {
        return completedPasses >= MAX_SEARCH_PASSES_WITHOUT_COLLECTION;
    }

    private void prepareUnderwaterSession(MinecraftClient client) {
        if (!underwaterSessionActive) {
            breathingAnchor = NativeTargeting.findBreathingAnchor(client, 16).orElse(null);
            underwaterSessionActive = breathingAnchor != null;
            underwaterSessionStartCollected = collected;
            underwaterSessionPatch = activePatchId;
        }
        if (breathingAnchor != null) {
            double distance = Vec3d.ofBottomCenter(breathingAnchor).distanceTo(
                new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ())
            );
            retreatAirThreshold = GravelCollectionPolicy.retreatAirThreshold(distance);
        }
    }

    private boolean shouldBeginPlannedRetreat(MinecraftClient client) {
        return isGravelRequest()
            && underwaterSessionActive
            && breathingAnchor != null
            && !"retreating_to_air".equals(phase)
            && !"recovering_air".equals(phase)
            && client.player.isSubmergedInWater()
            && client.player.getAir() <= retreatAirThreshold;
    }

    private void beginPlannedRetreat(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        replay.cancel(bus, planner, "gravel_air_budget_retreat");
        planner.cancel("gravel_air_budget_retreat");
        bus.release(MotorSource.AUTONOMOUS);
        recordUnderwaterSession();
        target = null;
        originalBlock = null;
        selectedGravelApproach = null;
        planner.goTo(Vec3d.ofBottomCenter(breathingAnchor), MotorSource.AUTONOMOUS, 0.45);
        setPhase("retreating_to_air", nowNanos);
    }

    private void monitorPlannedRetreat(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().has("state")
            ? planner.status().get("state").getAsString()
            : "unknown";
        if (!client.player.isSubmergedInWater()) {
            planner.cancel("gravel_breathing_anchor_reached");
            bus.release(MotorSource.AUTONOMOUS);
            setPhase("recovering_air", nowNanos);
            return;
        }
        if ("succeeded".equals(plannerState)) {
            // The remembered voxel no longer provides air (usually a fluid
            // update). Relinquish to the independent quality-air search.
            resetDiveState();
            resetTargetForRetry(nowNanos);
            return;
        }
        if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            // Drop management so the independent emergency controller can take over.
            resetDiveState();
            resetTargetForRetry(nowNanos);
        }
    }

    private void monitorAirRecovery(
        MinecraftClient client,
        PlannerPort planner,
        MotorIntentBus bus,
        long nowNanos
    ) {
        bus.release(MotorSource.AUTONOMOUS);
        if (client.player.isSubmergedInWater() || client.player.getAir() < 299) return;
        resetDiveState();
        refreshSearchCandidates();
        setPhase("searching", nowNanos);
    }

    private void recordUnderwaterSession() {
        if (!underwaterSessionActive || underwaterSessionPatch.isBlank()) return;
        int yield = Math.max(0, collected - underwaterSessionStartCollected);
        gravelSessionYields.computeIfAbsent(underwaterSessionPatch, ignored -> new java.util.ArrayList<>())
            .add(yield);
        underwaterSessionActive = false;
    }

    private boolean shouldEscalateToDoor(String patchId) {
        return !patchId.isBlank() && GravelCollectionPolicy.shouldUseDoor(
            gravelSessionYields.getOrDefault(patchId, List.of())
        );
    }

    private void resetDiveState() {
        underwaterSessionActive = false;
        underwaterSessionStartCollected = collected;
        underwaterSessionPatch = "";
        breathingAnchor = null;
        retreatAirThreshold = 0;
    }

    private boolean beginGravelDoorPlacement(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        List<BlockPos> patch = gravelPatchMembers.getOrDefault(activePatchId, List.of());
        gravelDoorStation = GravelCollectionPolicy.selectDoorStation(
            new GravelWorldView(client),
            patch
        );
        if (gravelDoorStation == null) {
            candidateOutcomes.put(target, "DOOR_ESCALATION_NO_SAFE_TWO_WATER_COLUMN");
            statusChanged = true;
            return false;
        }
        if (client.world.getBlockState(gravelDoorStation).getBlock() instanceof DoorBlock) {
            gravelDoorReady = true;
            breathingAnchor = gravelDoorStation.toImmutable();
            return false;
        }
        gravelDoorItem = findWoodenDoorItem(client);
        if (gravelDoorItem.isBlank()) {
            missingMaterial = "#wooden_door";
            fail(planner, replay, bus, "MISSING_MATERIAL:WOODEN_DOOR", nowNanos);
            return true;
        }
        gravelDoorAttemptedPatches.add(activePatchId);
        replay.load(NativeCommandPrograms.placeBlockAt(
            gravelDoorStation,
            gravelDoorStation.down(),
            net.minecraft.util.math.Direction.UP,
            gravelDoorItem,
            true,
            "gravel underwater door workstation"
        ));
        replay.start(bus);
        setPhase("placing_gravel_door", nowNanos);
        return true;
    }

    private void monitorGravelDoorPlacement(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String replayState = replay.status().has("state")
            ? replay.status().get("state").getAsString()
            : "unknown";
        if (!"succeeded".equals(replayState)
            && !"failed".equals(replayState)
            && !"interrupted".equals(replayState)) return;
        gravelDoorReady = "succeeded".equals(replayState)
            || (gravelDoorStation != null
                && client.world.getBlockState(gravelDoorStation).getBlock() instanceof DoorBlock);
        candidateOutcomes.put(
            target,
            gravelDoorReady ? "DOOR_WORKSTATION_READY" : "DOOR_WORKSTATION_PLACEMENT_FAILED_FALLBACK_DIVE"
        );
        replay.cancel(bus, planner, "gravel_door_placement_complete");
        bus.release(MotorSource.AUTONOMOUS);
        if (selectedGravelApproach != null && selectedGravelApproach.submerged()) {
            prepareUnderwaterSession(client);
        }
        beginTargetBreak(client, replay, bus, nowNanos);
    }

    private static String findWoodenDoorItem(MinecraftClient client) {
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty()) continue;
            String item = Registries.ITEM.getId(stack.getItem()).getPath();
            if (item.endsWith("_door")
                && !item.equals("iron_door")
                && !item.startsWith("copper_")) return item;
        }
        return "";
    }

    private record GravelWorldView(MinecraftClient client) implements GravelCollectionPolicy.WorldView {
        @Override
        public boolean water(BlockPos pos) {
            return client.world.getFluidState(pos).isIn(FluidTags.WATER);
        }

        @Override
        public boolean solidSupport(BlockPos pos) {
            return !client.world.getBlockState(pos).getCollisionShape(client.world, pos).isEmpty();
        }

        @Override
        public boolean fallingGravelRisk(BlockPos pos) {
            return client.world.getBlockState(pos).isOf(Blocks.GRAVEL);
        }
    }

    private boolean pickupTimedOut(long nowNanos) {
        return pickupStartedNanos > 0L && nowNanos - pickupStartedNanos > PICKUP_TIMEOUT;
    }

    static boolean pickupInventoryEvidence(
        int inventoryBefore,
        int inventoryFloor,
        int inventoryObserved,
        boolean producedDropTracked
    ) {
        return inventoryObserved > inventoryBefore
            || (producedDropTracked && inventoryObserved > inventoryFloor);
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
        nextPickupSearchNanos = 0L;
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
        cancelPendingSearch();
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

    public synchronized boolean isManagingGravelDive() {
        return "running".equals(state)
            && isGravelRequest()
            && (underwaterSessionActive
                || "retreating_to_air".equals(phase)
                || "recovering_air".equals(phase));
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
        result.addProperty("search_passes", searchPasses);
        result.addProperty("candidate_index", searchCandidateIndex);
        result.addProperty("candidate_count", searchCandidates.size());
        if (isGravelRequest()) {
            result.addProperty("patch_page", gravelPatchPage + 1);
            result.addProperty("patches_per_page", GravelCollectionPolicy.PATCHES_PER_PAGE);
            result.addProperty("underwater_session", underwaterSessionActive);
            result.addProperty("retreat_air_threshold", retreatAirThreshold);
            if (selectedGravelApproach != null) {
                result.addProperty(
                    "gravel_stance",
                    selectedGravelApproach.submerged() ? "submerged_swim" : "non_submerged"
                );
            }
            if (breathingAnchor != null) result.add("breathing_anchor", coordinate(breathingAnchor));
            if (gravelDoorStation != null) result.add("door_station", coordinate(gravelDoorStation));
            result.addProperty("door_ready", gravelDoorReady);
            if (!gravelDoorItem.isBlank()) result.addProperty("door_item", gravelDoorItem);
            if (!activePatchId.isBlank()) {
                List<Integer> yields = gravelSessionYields.getOrDefault(activePatchId, List.of());
                JsonArray sessions = new JsonArray();
                yields.forEach(sessions::add);
                result.add("underwater_session_yields", sessions);
            }
        }
        if (!missingMaterial.isBlank()) {
            JsonArray missing = new JsonArray();
            JsonObject material = new JsonObject();
            material.addProperty("item", missingMaterial);
            material.addProperty("required", 1);
            material.addProperty("available", 0);
            missing.add(material);
            result.add("missing_materials", missing);
        }
        if (!activePatchId.isBlank()) result.addProperty("active_patch", activePatchId);
        if (selectedPatchRank > 0) result.addProperty("patch_rank", selectedPatchRank);
        result.addProperty("search_pending", pendingSearch != null && !pendingSearch.isDone());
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

    private static JsonObject coordinate(BlockPos pos) {
        JsonObject result = new JsonObject();
        result.addProperty("x", pos.getX());
        result.addProperty("y", pos.getY());
        result.addProperty("z", pos.getZ());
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

    private boolean currentlyAccepted(MinecraftClient client, BlockPos position, String blockPath) {
        if (isAnyLog(requestedBlock) && selectedLogType.isBlank()) {
            return client.world.getBlockState(position).isIn(net.minecraft.registry.tag.BlockTags.LOGS);
        }
        return acceptedBlocks.contains(blockPath);
    }

    private void cancelPendingSearch() {
        if (pendingSearch != null) pendingSearch.cancel(false);
        pendingSearch = null;
    }
}
