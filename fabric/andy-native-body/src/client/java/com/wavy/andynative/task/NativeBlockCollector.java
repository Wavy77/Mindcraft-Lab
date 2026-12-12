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
import java.util.ArrayList;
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
    /** Safety owns the motor this tick; task deadlines must not consume its time. */
    public synchronized void pauseForSafety(long elapsedNanos) {
        localItemPickup.pause(Math.max(0L, elapsedNanos));
        pickupArrivalRecovery.pause(Math.max(0L, elapsedNanos));
        if (phaseStartedNanos > 0) phaseStartedNanos += Math.max(0L, elapsedNanos);
        if (pickupStartedNanos > 0) pickupStartedNanos += Math.max(0L, elapsedNanos);
        if (nextPickupSearchNanos > 0) nextPickupSearchNanos += Math.max(0L, elapsedNanos);
        if (columnProgressNanos > 0) columnProgressNanos += Math.max(0L, elapsedNanos);
    }

    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/collect_blocks");
    private static final BlockSearch.Options SEARCH_OPTIONS = BlockSearch.Options.defaults().withLimit(60);
    private static final BlockSearch.Options DEEP_DIAMOND_SEARCH = SEARCH_OPTIONS.withRadius(128);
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
    private ResourceApproachTarget approachOnly;
    private String approachFunctionLog = "";
    private Block pinnedOriginalBlock;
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
    private String repeatUntilItem = "";
    private int repeatUntilCount;
    private int repeatMaxAttempts;
    private int repeatAttempts;
    private int repeatObserved;
    private boolean finishAtDrop;
    private String pendingSuccessReason = "requested_blocks_collected";
    private BlockPos target;
    private Block originalBlock;
    private NativeTargeting.ExcavationApproach excavationApproach;
    private final NativeBlockSearch blockSearch = new NativeBlockSearch();
    private CompletableFuture<BlockSearch.Result> pendingSearch;
    private boolean localHarvestOnly;
    private String woodSearchRequest = "";
    private Set<BlockPos> selectedLocalLogs;
    private boolean directPickupFirst = true;
    private List<BlockSearch.Candidate> searchCandidates = List.of();
    private List<BlockSearch.Candidate> allSearchCandidates = List.of();
    private final Map<String, List<BlockPos>> gravelPatchMembers = new HashMap<>();
    private int searchCandidateIndex;
    private int gravelPatchPage;
    private String activePatchId = "";
    private int selectedPatchRank;
    private boolean searchRefreshAllowed;
    private final Map<BlockPos, String> candidateOutcomes = new LinkedHashMap<>();
    private final Set<String> attemptedPatchIds = new LinkedHashSet<>();
    private final Set<String> evaluatedOrePatchIds = new LinkedHashSet<>();
    private final List<MiningApproachChoice.Option> oreApproachOptions = new ArrayList<>();
    private int routeRejected;
    private int searchPasses;
    private String lastRouteProbe = "";
    private String selectionStrategy = "generic_block_search";
    private Map<UUID, Integer> preBreakDropEntities = Map.of();
    private UUID trackedDropUuid;
    private Vec3d trackedDropPosition;
    private String trackedDropItem = "";
    private int trackedDropCount;
    private boolean trackedDropOnGround;
    private String pickupStrategy = "";
    private int pickupRetargets;
    private long pickupStartedNanos;
    private final LocalItemPickup localItemPickup = new LocalItemPickup();
    private final PickupArrivalRecovery pickupArrivalRecovery = new PickupArrivalRecovery();
    private long nextPickupSearchNanos;
    private long phaseStartedNanos;
    private boolean statusChanged;
    private NativeTargeting.ResourceInteractionApproach selectedGravelApproach;
    private PlannerPort.MiningApproach miningApproach;
    private BlockPos excavationStaging;
    private BlockPos excavationStepFeet;
    private BlockPos excavationStepStartFeet;
    private BlockPos queuedExcavationFeet;
    private final Set<BlockPos> rejectedExcavationSteps = new LinkedHashSet<>();
    private int excavationStepCount;
    private BlockPos excavationServiceAnchor;
    private boolean reactiveExcavationUsed;
    private boolean serviceReturnFallback;
    private int approachBreakBudget = Integer.MAX_VALUE;
    private int approachBreaksUsed;
    private int approachRouteBreaksObserved;
    private final Map<BlockPos, Integer> excavationVisits = new HashMap<>();
    private final Map<BlockPos, Integer> clearedResourcePlants = new HashMap<>();
    private final Map<BlockPos, BlockPos> failedLocalResources = new HashMap<>();
    private String failedPatchContinuation = "";
    private int localPatchRouteChecks;
    private final ManagedDiveController managedDive = new ManagedDiveController();
    private final WaterSafetyPatchFailures waterPatchFailures = new WaterSafetyPatchFailures();
    private final Set<BlockPos> waterRejectedBlocks = new LinkedHashSet<>();
    private final Set<BlockPos> attemptedSurfaceColumns = new LinkedHashSet<>();
    private final NativeDigDownTask resourceDigDown = new NativeDigDownTask();
    private SurfaceDigDownApproach.Plan surfaceColumn;
    private int surfaceColumnAttempts;
    private int surfaceColumnFallbacks;
    private long columnProgressNanos;
    private BlockPos columnProgressFeet;
    private Block columnProgressFloor;
    private int gravelDiveStartCollected;
    private String gravelDivePatch = "";
    private final Map<String, List<Integer>> gravelSessionYields = new HashMap<>();
    private BlockPos gravelDoorStation;
    private String gravelDoorItem = "";
    private boolean gravelDoorReady;
    private String missingMaterial = "";
    private final Set<String> gravelDoorAttemptedPatches = new LinkedHashSet<>();
    private boolean localWorksiteStoneMode;
    private BlockPos portalDirtAnchor;
    private Set<BlockPos> portalProtected = Set.of();
    private final Set<BlockPos> rejectedPortalDirt = new LinkedHashSet<>();

    public NativeBlockCollector(RankingDecisionLogger rankingDecisions) {
        this.rankingDecisions = rankingDecisions;
    }

    public synchronized void startPortalDirt(BlockPos anchor, Set<BlockPos> protectedBlocks, int count,
        PlannerPort planner, MotorProgramReplay replay, MotorIntentBus bus) {
        // Dirt is still an exact material for the temporary water plug. The
        // six structural placements are supplied by ScaffoldMaterialService.
        start("dirt", count, planner, replay, bus);
        portalDirtAnchor = anchor.toImmutable();
        portalProtected = Set.copyOf(protectedBlocks);
        selectionStrategy = "anchor_local_dirt_inventory_target";
    }

    private void searchPortalDirt(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        inventoryObserved = countAcceptedDrops(client);
        if (inventoryObserved >= requested) {
            state = "succeeded";
            reason = "portal_dirt_stock_verified";
            setPhase("succeeded", nowNanos);
            return;
        }
        List<BlockPos> candidates = new java.util.ArrayList<>();
        for (BlockPos p : BlockPos.iterate(portalDirtAnchor.add(-4, -3, -4), portalDirtAnchor.add(4, 3, 4))) {
            int dx = p.getX() - portalDirtAnchor.getX(), dz = p.getZ() - portalDirtAnchor.getZ();
            if (dx * dx + dz * dz > 16 || portalProtected.contains(p) || rejectedPortalDirt.contains(p) || !client.world.isChunkLoaded(p)) continue;
            boolean containsFluid = false;
            for (var direction : net.minecraft.util.math.Direction.values()) {
                if (!client.world.getBlockState(p.offset(direction)).getFluidState().isEmpty()) containsFluid = true;
            }
            if (containsFluid) continue;
            if (client.world.getBlockState(p).isOf(Blocks.DIRT) || client.world.getBlockState(p).isOf(Blocks.GRASS_BLOCK)) candidates.add(p.toImmutable());
        }
        if (candidates.isEmpty()) {
            fail(planner, replay, bus, "ANCHOR_LOCAL_DIRT_INSUFFICIENT:stock=" + inventoryObserved + ":required=" + requested + ":anchor=" + portalDirtAnchor, nowNanos);
            return;
        }
        var approach = planner.planMiningApproach(client, candidates, portalProtected);
        if (planner.planningPending()) return;
        if (approach.isEmpty()) {
            fail(planner, replay, bus, "ANCHOR_LOCAL_DIRT_UNREACHABLE:anchor=" + portalDirtAnchor, nowNanos);
            return;
        }
        miningApproach = approach.get();
        target = miningApproach.target();
        originalBlock = client.world.getBlockState(target).getBlock();
        var protectedRoute = new java.util.HashSet<>(portalProtected);
        protectedRoute.addAll(candidates);
        planner.followMiningApproach(miningApproach, MotorSource.AUTONOMOUS, protectedRoute);
        setPhase("approaching_mining_target", nowNanos);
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
        resourceDigDown.cancel(bus, "collect_blocks_started");
        surfaceColumn = null;
        surfaceColumnAttempts = 0;
        surfaceColumnFallbacks = 0;
        attemptedSurfaceColumns.clear();
        waterPatchFailures.reset();
        waterRejectedBlocks.clear();
        replay.cancel(bus, planner, "collect_blocks_started");
        bus.release(MotorSource.AUTONOMOUS);
        requestedBlock = normalized;
        woodSearchRequest = "";
        approachOnly = null;
        approachFunctionLog = "";
        pinnedOriginalBlock = null;
        localWorksiteStoneMode = false;
        portalDirtAnchor = null;
        portalProtected = Set.of();
        rejectedPortalDirt.clear();
        selectedLogType = "";
        selectedPlankType = "";
        acceptedBlocks = isAnyLog(normalized) ? Set.of() : acceptedBlockPaths(normalized);
        acceptedDrops = isAnyLog(normalized) ? Set.of() : acceptedDropPaths(normalized);
        localHarvestOnly=false;
        selectedLocalLogs = null;
        directPickupFirst = true;
        requested = count;
        collected = 0;
        repeatUntilItem = "";
        repeatUntilCount = 0;
        repeatMaxAttempts = 0;
        repeatAttempts = 0;
        repeatObserved = 0;
        finishAtDrop = false;
        pendingSuccessReason = "requested_blocks_collected";
        inventoryBefore = 0;
        inventoryFloor = 0;
        inventoryObserved = 0;
        target = null;
        originalBlock = null;
        excavationApproach = null;
        searchCandidates = List.of();
        allSearchCandidates = List.of();
        gravelPatchMembers.clear();
        cancelPendingSearch();
        searchCandidateIndex = 0;
        gravelPatchPage = 0;
        activePatchId = "";
        selectedPatchRank = 0;
        miningApproach = null;
        searchRefreshAllowed = false;
        candidateOutcomes.clear();
        attemptedPatchIds.clear();
        evaluatedOrePatchIds.clear();
        oreApproachOptions.clear();
        routeRejected = 0;
        searchPasses = 0;
        lastRouteProbe = "";
        selectionStrategy = "generic_block_search";
        excavationStaging = null;
        excavationStepFeet = null;
        queuedExcavationFeet = null;
        rejectedExcavationSteps.clear();
        excavationStepCount = 0;
        excavationServiceAnchor = null;
        reactiveExcavationUsed = false;
        serviceReturnFallback = false;
        approachBreakBudget = Integer.MAX_VALUE;
        approachBreaksUsed = 0;
        approachRouteBreaksObserved = 0;
        excavationVisits.clear();
        clearedResourcePlants.clear();
        failedLocalResources.clear();
        failedPatchContinuation = "";
        localPatchRouteChecks = 0;
        resetPickupTracking();
        resetManagedDive();
        gravelDoorStation = null;
        gravelDoorItem = "";
        gravelDoorReady = false;
        missingMaterial = "";
        reason = "";
        state = "running";
        setPhase("searching", System.nanoTime());
    }

    /** Use full block discovery and route planning when TREE harvest could not finish. */
    public synchronized void startWoodSearch(int count, String requestId, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus) {
        start("any_log", count, planner, replay, bus);
        woodSearchRequest = requestId;
    }

    /** Tree steering owns travel. This collector only acquires current-eye blocks and their drops. */
    public synchronized void startLocalHarvest(int count,PlannerPort planner,MotorProgramReplay replay,MotorIntentBus bus) {
        startLocalHarvest(count,planner,replay,bus,true);
    }

    public synchronized void startLocalHarvest(int count,PlannerPort planner,MotorProgramReplay replay,MotorIntentBus bus,
        boolean directPickupFirst) {
        start("any_log",count,planner,replay,bus);localHarvestOnly=true;
        this.directPickupFirst = directPickupFirst;
        selectionStrategy="current_eye_tree_harvest";
    }
    public synchronized void offerLocalHarvestCandidates(List<BlockSearch.Candidate> candidates) {
        if(!localHarvestOnly||!state.equals("running"))return;
        var merged=new LinkedHashMap<BlockPos,BlockSearch.Candidate>();
        for(var candidate:candidates)merged.put(candidate.coord(),candidate);
        for(var candidate:allSearchCandidates)merged.putIfAbsent(candidate.coord(),candidate);
        allSearchCandidates=merged.values().stream().limit(256).toList();
        searchCandidates=allSearchCandidates;
    }
    public synchronized void selectLocalHarvestCandidates(List<BlockSearch.Candidate> candidates) {
        if (!localHarvestOnly || !state.equals("running")) throw new IllegalStateException("Local harvest is not running");
        selectedLocalLogs = candidates.stream().map(BlockSearch.Candidate::coord)
            .collect(java.util.stream.Collectors.toUnmodifiableSet());
        offerLocalHarvestCandidates(candidates);
    }
    public synchronized boolean localHarvestInteractionActive() {
        return localHarvestOnly&&state.equals("running")&&!phase.equals("searching");
    }
    public synchronized List<BlockSearch.Candidate> localHarvestCandidates() {
        return localHarvestOnly ? allSearchCandidates : List.of();
    }
    /** Reuse ordinary resource acquisition, but pin discovery and stop before its target attack. */
    public synchronized void startApproach(MinecraftClient client, BlockPos coord, String command,
        PlannerPort planner, MotorProgramReplay replay, MotorIntentBus bus,
        java.util.function.Consumer<JsonObject> observer) {
        if (client.player == null || client.world == null) throw new IllegalStateException("BODY_NOT_IN_WORLD");
        if (client.world.isOutOfHeightLimit(coord) || !client.world.isChunkLoaded(coord))
            throw new IllegalArgumentException("GETTO_TARGET_NOT_LOADED");
        String path = Registries.BLOCK.getId(client.world.getBlockState(coord).getBlock()).getPath();
        ResourceApproachTarget request = new ResourceApproachTarget(coord, path, command);
        start(request.resourceQuery(), 1, planner, replay, bus);
        approachOnly = request;
        pinnedOriginalBlock = client.world.getBlockState(coord).getBlock();
        approachFunctionLog = planner.beginResourceApproachDuty(command, coord, observer);
    }

    /** Keeps probabilistic drops such as flint inside one collection session so
     * the active patch and its local route context survive between breaks. */
    public synchronized void startUntil(
        String blockIdentifier,
        int countPerAttempt,
        String untilItem,
        int untilCount,
        int maxAttempts,
        boolean finishAtDrop,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus
    ) {
        validateRequestedCount(untilCount);
        validateRequestedCount(maxAttempts);
        String normalizedUntil = stripNamespace(untilItem);
        if (normalizedUntil.isBlank()) throw new IllegalArgumentException("until item is required");
        start(blockIdentifier, countPerAttempt, planner, replay, bus);
        repeatUntilItem = normalizedUntil;
        repeatUntilCount = untilCount;
        repeatMaxAttempts = maxAttempts;
        this.finishAtDrop = finishAtDrop && (isGravelRequest() && "flint".equals(normalizedUntil)
            || "diamond_ore".equals(requestedBlock) && "diamond".equals(normalizedUntil));
        statusChanged = true;
    }

    /**
     * Collects only already exposed stone in the grounded starter worksite.
     * This deliberately bypasses generic Block Search and buried-target
     * excavation; replay still owns the actual break and pickup verification.
     */
    public synchronized void startLocalWorksiteStone(
        int count,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus
    ) {
        start("stone", count, planner, replay, bus);
        localWorksiteStoneMode = true;
        statusChanged = true;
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
        if (rejectWaterInterruptedPatch(client, planner, replay, bus, nowNanos)) return;
        if (!repeatUntilItem.isBlank() && "searching".equals(phase)) {
            repeatObserved = countInventoryItem(client, repeatUntilItem);
            if (repeatObserved >= repeatUntilCount) {
                planner.cancel("repeat_until_item_already_present");
                bus.release(MotorSource.AUTONOMOUS);
                finishSuccessfulCollection(
                    client, planner, bus, nowNanos, "repeat_until_item_collected");
                return;
            }
        }
        blockSearch.tick();
        if (approachOnly != null && (!client.world.isChunkLoaded(approachOnly.block())
            || client.world.getBlockState(approachOnly.block()).getBlock() != pinnedOriginalBlock)) {
            fail(planner, replay, bus, "GETTO_TARGET_CHANGED_OR_UNLOADED", nowNanos);
            return;
        }
        if (shouldBeginPlannedRetreat(client)) {
            beginPlannedRetreat(client, planner, replay, bus, nowNanos);
            return;
        }
        if (!localWorksiteStoneMode && portalDirtAnchor == null
            && Set.of("searching", "planning_excavation_column", "approaching_excavation_column",
                "excavating_toward_resource", "approaching_mining_target").contains(phase)
            && tryLocalResourceAcquisition(client, planner, replay, bus, nowNanos)) return;
        switch (phase) {
            case "planning_surface_column" -> planSurfaceColumnRun(client, planner, replay, bus, nowNanos);
            case "approaching_surface_column" -> monitorSurfaceColumn(client, planner, replay, bus, nowNanos);
            case "digging_resource_column" -> monitorResourceColumnDig(client, planner, replay, bus, nowNanos);
            case "searching" -> search(client, planner, replay, bus, nowNanos);
            case "approaching_mining_target" -> monitorMiningApproach(client, planner, replay, bus, nowNanos);
            case "planning_excavation_column" -> planExcavationColumn(client, planner, replay, bus, nowNanos);
            case "approaching_excavation_column" -> monitorExcavationColumn(client, planner, replay, bus, nowNanos);
            case "excavating_toward_resource" -> monitorReactiveExcavation(client, planner, replay, bus, nowNanos);
            case "returning_to_service_anchor" -> monitorServiceAnchorReturn(client, planner, replay, bus, nowNanos);
            case "excavating_target" -> monitorTargetExcavation(client, planner, replay, bus, nowNanos);
            case "breaking" -> monitorBreak(client, planner, replay, bus, nowNanos);
            case "preparing_resource_interaction" -> monitorBreak(client, planner, replay, bus, nowNanos);
            case "clearing_resource_plant" -> monitorResourcePlantClearance(client, planner, replay, bus, nowNanos);
            case "locating_drop" -> locateDrop(client, planner.forDropPickup(), replay, bus, nowNanos);
            case "collecting_drop" -> collectDrop(client, planner.forDropPickup(), replay, bus, nowNanos);
            case "retreating_to_air" -> monitorPlannedRetreat(client, planner, replay, bus, nowNanos);
            case "recovering_air" -> monitorAirRecovery(client, planner, bus, nowNanos);
            case "placing_gravel_door" -> monitorGravelDoorPlacement(client, planner, replay, bus, nowNanos);
            default -> fail(planner, replay, bus, "INVALID_TASK_PHASE", nowNanos);
        }
    }

    private boolean tryLocalResourceAcquisition(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        // Replay binds a supported stance. Do not bind an airborne pickup pose as an arrived stance.
        if (!client.player.isOnGround() && !client.player.isSwimming()) return false;
        LinkedHashSet<BlockPos> nearby = new LinkedHashSet<>();
        if (client.crosshairTarget instanceof net.minecraft.util.hit.BlockHitResult hit)
            nearby.add(hit.getBlockPos().toImmutable());
        if (target != null) nearby.add(target);
        allSearchCandidates.stream()
            .sorted(Comparator.comparing((BlockSearch.Candidate c) ->
                !activePatchId.equals(c.metadata().getOrDefault("patch_id", "")))
                .thenComparingDouble(c -> client.player.squaredDistanceTo(Vec3d.ofCenter(c.coord()))))
            .map(BlockSearch.Candidate::coord)
            .filter(p -> client.player.getEyePos().squaredDistanceTo(Vec3d.ofCenter(p))
                <= Math.pow(client.player.getBlockInteractionRange() + 0.9, 2))
            .limit(16).forEach(nearby::add);
        return tryLocalResourceAcquisition(client, planner, replay, bus, nowNanos, List.copyOf(nearby), true);
    }

    private boolean tryLocalResourceAcquisition(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos, List<BlockPos> nearby,
        boolean allowPlantClearance) {
        if (!client.player.isOnGround() && !client.player.isSwimming()) return false;
        var match = LocalResourceAcquisition.find(nearby, new LocalResourceAcquisition.World() {
            public boolean mineable(BlockPos p) {
                return (selectedLocalLogs == null || selectedLocalLogs.contains(p))
                    && !client.player.getBlockPos().equals(failedLocalResources.get(p)) && client.world.isChunkLoaded(p)
                    && currentlyAccepted(client, p, Registries.BLOCK.getId(client.world.getBlockState(p).getBlock()).getPath())
                    && NativeTargeting.canMineResourceBlock(client, p);
            }
            public Optional<Vec3d> visibleAim(BlockPos p) {
                return NativeTargeting.findVisibleAimPointFromCurrentEye(client, p, Vec3d.ofCenter(p), null);
            }
            public Optional<BlockPos> clearablePlant(BlockPos p) {
                return allowPlantClearance && clearedResourcePlants.getOrDefault(p, 0) < 8
                    ? NativeTargeting.findClearablePlantFromCurrentEye(client, p) : Optional.empty();
            }
        });
        if (match.isEmpty()) return false;
        var acquired = match.get();
        target = acquired.resource();
        originalBlock = client.world.getBlockState(target).getBlock();
        allSearchCandidates.stream().filter(c -> c.coord().equals(target)).findFirst().ifPresent(this::selectPatch);
        if (!lockLogSpeciesIfNeeded(nowNanos)) return true;
        cancelPendingSearch();
        planner.cancel("current_eye_resource_acquired");
        resourceDigDown.cancel(bus, "current_eye_resource_acquired");
        surfaceColumn = null;
        bus.release(MotorSource.AUTONOMOUS);
        if (acquired.plant() == null) {
            selectionStrategy = "current_eye_resource";
            beginAcquiredTarget(client, acquired.aim(), "current_eye_resource", planner, replay, bus, nowNanos);
        } else {
            clearedResourcePlants.merge(target, 1, Integer::sum);
            selectionStrategy = "clear_resource_plant";
            var plantProgram=localHarvestOnly
                ? NativeCommandPrograms.breakBlockFromCurrentPosition(acquired.plant(),Vec3d.ofCenter(acquired.plant()),"clear plant before mining "+target)
                : NativeCommandPrograms.breakBlock(acquired.plant(), "clear plant before mining " + target);
            replay.load(plantProgram);
            replay.start(bus);
            setPhase("clearing_resource_plant", nowNanos);
        }
        return true;
    }

    private void monitorResourcePlantClearance(MinecraftClient client, PlannerPort planner, MotorProgramReplay replay,
        MotorIntentBus bus, long nowNanos) {
        String replayState = replay.status().get("state").getAsString();
        if (!Set.of("succeeded", "failed", "interrupted").contains(replayState)) return;
        if (!"succeeded".equals(replayState)) {
            if (target != null) failedLocalResources.put(target, client.player.getBlockPos().toImmutable());
            resetTargetForRetry(nowNanos);
        } else {
            reopenPatchAfterSuccessfulBreak(attemptedPatchIds, activePatchId);
            miningApproach = null;
            setPhase("searching", nowNanos);
        }
        planner.cancel("resource_plant_clearance_complete");
        bus.release(MotorSource.AUTONOMOUS);
    }

    private void search(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        // No discovery, stance generation, route search or approach motor in local harvest mode.
        // tick() already tried the shared current-eye acquisition before reaching this entry.
        if(localHarvestOnly)return;
        if (portalDirtAnchor != null) {
            searchPortalDirt(client, planner, replay, bus, nowNanos);
            return;
        }
        if (localWorksiteStoneMode) {
            searchLocalWorksiteStone(client, planner, replay, bus, nowNanos);
            return;
        }
        if (tryActivePatchContinuation(client, planner, replay, bus, nowNanos)) return;
        BlockSearch.Target searchTarget = BlockSearch.Target.of(requestedBlock, acceptedBlocks);
        if (searchCandidates.isEmpty() && searchCandidateIndex == 0) {
            if (pendingSearch == null) {
                pendingSearch = approachOnly == null ? blockSearch.findCandidates(
                    searchTarget,
                    NativeBlockSearch.context(client),
                    finishAtDrop && "diamond_ore".equals(requestedBlock) && client.player.getBlockY() > 32
                        ? DEEP_DIAMOND_SEARCH : SEARCH_OPTIONS
                ) : blockSearch.findPinnedCandidate(searchTarget, NativeBlockSearch.context(client),
                    SEARCH_OPTIONS, approachOnly.block());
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
            BlockPos commitmentAnchor = excavationServiceAnchor == null
                ? client.player.getBlockPos()
                : excavationServiceAnchor;
            // Ore scores order cheap scan pages; the approach options below
            // decide which patch to commit to using route and excavation cost.
            List<BlockSearch.Candidate> reservoir = searchTarget.family() == BlockSearch.Family.ORE
                ? result.rankedReservoir()
                : MiningCommitmentPolicy.rank(result.rankedReservoir(), commitmentAnchor,
                    remainingToolDurability(client, searchTarget.family()));
            // Preserve rejection across scan pages, rescans, and patch seed changes.
            for (BlockSearch.Patch patch : result.patches()) {
                if (waterPatchFailures.rejected(patch.id())
                    || patch.members().stream().anyMatch(waterRejectedBlocks::contains)) {
                    waterRejectedBlocks.addAll(patch.members());
                }
            }
            allSearchCandidates = BlockSearchInference.preferPatch(reservoir, activePatchId).stream()
                .filter(c -> !waterPatchFailures.rejected(
                    com.wavy.andynative.search.MiningPatchPage.patchId(c)))
                .filter(c -> !waterRejectedBlocks.contains(c.coord())).toList();
            if (approachOnly != null) allSearchCandidates = approachOnly.pin(allSearchCandidates);
            gravelPatchMembers.clear();
            for (BlockSearch.Patch patch : result.patches()) {
                gravelPatchMembers.put(patch.id(), patch.members());
                if (approachOnly != null && patch.members().contains(approachOnly.block()))
                    planner.protectResourceApproachPatch(Set.copyOf(patch.members()));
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
        if (searchTarget.family() == BlockSearch.Family.ORE) {
            evaluateOreApproaches(client, planner, replay, bus, nowNanos);
            return;
        }
        List<BlockSearch.Candidate> patchCandidates = com.wavy.andynative.search.MiningPatchPage.nextPatch(
            searchCandidates, attemptedPatchIds);
        if (patchCandidates.isEmpty()) {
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
        String patchId = com.wavy.andynative.search.MiningPatchPage.patchId(patchCandidates.getFirst());
        attemptedPatchIds.add(patchId);
        searchCandidateIndex = attemptedPatchIds.size();
        List<BlockSearch.Candidate> viable = patchCandidates.stream()
            .filter(candidate -> approachOnly != null || isPatchFrontier(candidate))
            .filter(candidate -> currentlyAccepted(client, candidate.coord(),
                Registries.BLOCK.getId(client.world.getBlockState(candidate.coord()).getBlock()).getPath()))
            .toList();
        if (viable.isEmpty()) {
            statusChanged = true;
            return;
        }
        BlockSearch.Candidate representative = viable.getFirst();
        selectPatch(representative);
        target = representative.coord();
        originalBlock = client.world.getBlockState(target).getBlock();
        if (!lockLogSpeciesIfNeeded(nowNanos)) return;

        Optional<Vec3d> currentAim = NativeTargeting.findVisibleAimPointFromCurrentEye(
            client, target, Vec3d.ofCenter(target), null);
        if (currentAim.isPresent()) {
            beginAcquiredTarget(client, currentAim.get(), "current_eye_patch_target", planner, replay, bus, nowNanos);
            return;
        }
        if (tryDirectResourceStance(client, planner, nowNanos)) return;
        // Underground gravel can be exposed inside a cave. Try the cheap surface
        // decomposition before any stance search, not just for fully buried patches.
        if (trySurfaceColumn(client, planner, nowNanos)) return;
        if (isBuriedPatch(viable)) {
            beginReactiveResourceApproach(client, planner, replay, bus, representative, viable, nowNanos);
            return;
        }
        Optional<PlannerPort.MiningApproach> approach = planner.planMiningApproach(
            client, viable.stream().map(BlockSearch.Candidate::coord).toList());
        if (planner.planningPending()) {
            attemptedPatchIds.remove(patchId);
            return;
        }
        if (approach.isEmpty()) {
            beginReactiveResourceApproach(client, planner, replay, bus, representative, viable, nowNanos);
            return;
        }
        miningApproach = approach.get();
        BlockSearch.Candidate selected = viable.stream()
            .filter(candidate -> candidate.coord().equals(miningApproach.target())).findFirst().orElseThrow();
        selectPatch(selected);
        selectionStrategy = "single_patch_mining_astar";
        target = miningApproach.target();
        originalBlock = client.world.getBlockState(target).getBlock();
        if (!lockLogSpeciesIfNeeded(nowNanos)) return;
        NativeTargeting.InteractionStance stance = new NativeTargeting.InteractionStance(
            miningApproach.feet(), target, miningApproach.aim());
        candidateOutcomes.put(target, "SELECTED_MINING_APPROACH:cost=" + miningApproach.route().cost()
            + ":submerged=" + miningApproach.submerged()
            + ":swimming=" + miningApproach.swimming());
        rankingDecisions.recordDecision(client.world.getTime(), requestedBlock, requested, collected,
            client.player.getBlockPos(), searchCandidates, searchCandidates.indexOf(selected), stance, candidateOutcomes);
        if (miningApproach.submerged()
            || miningApproach.route().steps().stream().anyMatch(step ->
                step.move() == com.wavy.andynative.planner.VoxelRoutePlanner.Move.SWIM)) {
            prepareManagedDive(client);
        }
        planner.followMiningApproach(miningApproach, MotorSource.AUTONOMOUS,
            Set.copyOf(viable.stream().map(BlockSearch.Candidate::coord).toList()));
        setPhase("approaching_mining_target", nowNanos);
    }

    private void evaluateOreApproaches(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        var skipped = new LinkedHashSet<>(attemptedPatchIds);
        skipped.addAll(evaluatedOrePatchIds);
        List<BlockSearch.Candidate> patch = com.wavy.andynative.search.MiningPatchPage.nextPatch(
            searchCandidates, skipped);
        if (patch.isEmpty()) {
            Optional<MiningApproachChoice.Option> choice = MiningApproachChoice.cheapest(oreApproachOptions);
            evaluatedOrePatchIds.clear();
            oreApproachOptions.clear();
            if (choice.isPresent()) {
                beginOreApproach(client, planner, replay, bus, choice.get(), nowNanos);
                return;
            }
            if (!advanceCandidatePageOrRefresh(client)) {
                if (searchPassExhausted(++searchPasses)) {
                    fail(planner, replay, bus, "NO_AFFORDABLE_ORE_APPROACH", nowNanos);
                } else {
                    refreshSearchCandidates();
                }
            }
            return;
        }
        String patchId = com.wavy.andynative.search.MiningPatchPage.patchId(patch.getFirst());
        oreApproachOptions.removeIf(option -> option.patchId().equals(patchId));
        List<BlockSearch.Candidate> viable = patch.stream()
            .filter(candidate -> approachOnly != null || isPatchFrontier(candidate))
            .filter(candidate -> currentlyAccepted(client, candidate.coord(),
                Registries.BLOCK.getId(client.world.getBlockState(candidate.coord()).getBlock()).getPath()))
            .toList();
        if (viable.isEmpty()) {
            evaluatedOrePatchIds.add(patchId);
            return;
        }
        BlockSearch.Candidate representative = viable.getFirst();
        Set<BlockPos> protectedOre = patch.stream()
            .map(BlockSearch.Candidate::coord).collect(java.util.stream.Collectors.toSet());
        int yield = Math.min(requested - collected, Math.max(1, representative.clusterSize()));
        int durability = remainingToolDurability(client, BlockSearch.Family.ORE);

        boolean deepDiamond = finishAtDrop && "diamond_ore".equals(requestedBlock)
            && client.player.getBlockY() > 32 && representative.coord().getY() < 16;
        if ("iron_ore".equals(requestedBlock) || deepDiamond) {
            for (BlockSearch.Candidate candidate : viable) {
                BlockPos ore = candidate.coord();
                if (!attemptedSurfaceColumns.add(ore.toImmutable())) continue;
                if (!NativeTargeting.canMineResourceBlock(client, ore)) continue;
                BlockPos marker = surfaceMarker(client, ore);
                if (deepDiamond && Math.abs(marker.getY() - client.player.getBlockY()) > 16) continue;
                var column = inspectSurfaceColumn(client, ore, marker, protectedOre);
                if (column.isEmpty() || durability < column.get().breaks().size() + yield + 4) continue;
                selectPatch(candidate);
                target = ore;
                originalBlock = client.world.getBlockState(ore).getBlock();
                attemptedPatchIds.add(patchId);
                searchCandidateIndex = attemptedPatchIds.size();
                approachBreakBudget = MiningApproachChoice.breakBudget(
                    MiningApproachChoice.MAX_APPROACH_BREAKS, durability, yield);
                approachBreaksUsed = approachRouteBreaksObserved = 0;
                startSurfaceColumn(client, planner, column.get(), nowNanos);
                return;
            }
        }

        if (planner.prefersDirectStanceTravel()) {
            selectPatch(representative);
            target=representative.coord();
            originalBlock=client.world.getBlockState(target).getBlock();
            if (tryDirectResourceStance(client,planner,nowNanos)) {
                attemptedPatchIds.add(patchId);
                searchCandidateIndex=attemptedPatchIds.size();
                return;
            }
        }

        if (!isBuriedPatch(viable)) {
            Optional<PlannerPort.MiningApproach> approach = planner.planMiningApproach(
                client, viable.stream().map(BlockSearch.Candidate::coord).toList());
            if (planner.planningPending()) return;
            approach.ifPresent(value -> oreApproachOptions.add(
                MiningApproachChoice.exposed(patchId, value.target(), value, yield)));
        }

        // The staging helper can fall back to Andy's current feet when no
        // upper position exists. That fallback is a tunnel, not an upper entry.
        List<BlockPos> entries = ResourceTravelHierarchy.stagingCandidates(client, representative.coord()).stream()
            .filter(feet -> feet.getY() >= representative.coord().getY() + 2)
            .toList();
        Optional<PlannerPort.PatchAccess> access = planner.planPatchAccess(client, entries, protectedOre);
        if (planner.planningPending()) return;
        access.flatMap(value -> MiningApproachChoice.upperEntry(patchId,
            representative.coord(), value, durability, yield))
            .ifPresent(oreApproachOptions::add);
        MiningApproachChoice.tunnel(patchId, representative.coord(),
            planner.estimateMiningTunnel(client, representative.coord(), protectedOre), durability, yield)
            .ifPresent(oreApproachOptions::add);
        evaluatedOrePatchIds.add(patchId);
        if (planner.prefersEstimatedApproachOrder()) {
            // The shared estimator already ordered patches. Price this patch's small
            // approach alternatives once, then execute instead of scanning every patch.
            var choice = MiningApproachChoice.cheapest(oreApproachOptions);
            if (choice.isPresent()) {
                evaluatedOrePatchIds.clear();
                oreApproachOptions.clear();
                beginOreApproach(client, planner, replay, bus, choice.get(), nowNanos);
            }
        }
    }

    private boolean tryActivePatchContinuation(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        if (collected == 0 || activePatchId.isBlank() || allSearchCandidates.isEmpty()) return false;
        BlockPos feet = com.wavy.andynative.planner.NativeMotorPlanner.playerFeet(client);
        List<BlockSearch.Candidate> nearby = activePatchContinuationCandidates(allSearchCandidates,
            activePatchId, feet).stream().filter(c -> client.world.isChunkLoaded(c.coord())
                && currentlyAccepted(client, c.coord(), Registries.BLOCK.getId(
                    client.world.getBlockState(c.coord()).getBlock()).getPath())
                && !client.player.getBlockPos().equals(failedLocalResources.get(c.coord()))).toList();
        if (nearby.isEmpty()) return false;
        if (planner.prefersDirectStanceTravel()) {
            target=nearby.getFirst().coord();
            originalBlock=client.world.getBlockState(target).getBlock();
            selectPatch(nearby.getFirst());
            if (tryDirectResourceStance(client,planner,nowNanos)) return true;
        }
        String key = activePatchId + ":" + feet + ":" + nearby.stream().map(BlockSearch.Candidate::coord).toList();
        if (key.equals(failedPatchContinuation)) return false;
        Set<BlockPos> preserved = allSearchCandidates.stream()
            .filter(c -> activePatchId.equals(c.metadata().getOrDefault("patch_id", "")))
            .map(BlockSearch.Candidate::coord).collect(java.util.stream.Collectors.toSet());
        var approach = planner.planLocalMiningApproach(client,
            nearby.stream().map(BlockSearch.Candidate::coord).toList(), preserved);
        if (planner.planningPending()) return true;
        localPatchRouteChecks++;
        if (approach.isEmpty()) {
            failedPatchContinuation = key;
            return false;
        }
        // Follow the already selected local route through the normal mining pipeline.
        miningApproach = approach.get();
        target = miningApproach.target();
        originalBlock = client.world.getBlockState(target).getBlock();
        selectPatch(nearby.stream().filter(c -> c.coord().equals(target)).findFirst().orElseThrow());
        selectionStrategy = "active_patch_local_approach";
        candidateOutcomes.put(target, "SELECTED_ACTIVE_PATCH_LOCAL:cost=" + miningApproach.route().cost());
        if (miningApproach.submerged() || miningApproach.swimming()) prepareManagedDive(client);
        planner.followMiningApproach(miningApproach, MotorSource.AUTONOMOUS, preserved);
        setPhase("approaching_mining_target", nowNanos);
        return true;
    }

    static List<BlockSearch.Candidate> activePatchContinuationCandidates(List<BlockSearch.Candidate> cached,
        String patch, BlockPos feet) {
        if (patch == null || patch.isBlank()) return List.of();
        return cached.stream().filter(c -> patch.equals(c.metadata().getOrDefault("patch_id", "")))
            .filter(c -> Math.abs(c.coord().getX() - feet.getX()) <= 6
                && Math.abs(c.coord().getY() - feet.getY()) <= 6
                && Math.abs(c.coord().getZ() - feet.getZ()) <= 6)
            .sorted(Comparator.comparingDouble(c -> c.coord().getSquaredDistance(feet)))
            .limit(16).toList();
    }

    private void beginOreApproach(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus,
        MiningApproachChoice.Option option, long nowNanos) {
        BlockSearch.Candidate selected = searchCandidates.stream()
            .filter(candidate -> option.patchId().equals(
                com.wavy.andynative.search.MiningPatchPage.patchId(candidate)))
            .filter(candidate -> candidate.coord().equals(option.ore()))
            .findFirst().orElse(null);
        if (selected == null) {
            setPhase("searching", nowNanos);
            return;
        }
        selectPatch(selected);
        attemptedPatchIds.add(option.patchId());
        searchCandidateIndex = attemptedPatchIds.size();
        target = option.ore();
        originalBlock = client.world.getBlockState(target).getBlock();
        approachBreakBudget = option.breakBudget();
        approachBreaksUsed = 0;
        approachRouteBreaksObserved = 0;
        excavationVisits.clear();
        excavationVisits.put(com.wavy.andynative.planner.NativeMotorPlanner.playerFeet(client), 1);
        selectionStrategy = "macro_" + option.kind().name().toLowerCase(Locale.ROOT);
        candidateOutcomes.put(target, "SELECTED_" + selectionStrategy
            + ":cost=" + String.format(Locale.ROOT, "%.2f", option.cost())
            + ":break_budget=" + approachBreakBudget);
        NativeTargeting.InteractionStance provisional = new NativeTargeting.InteractionStance(
            client.player.getBlockPos(), target, Vec3d.ofCenter(target));
        rankingDecisions.recordDecision(client.world.getTime(), requestedBlock, requested, collected,
            client.player.getBlockPos(), searchCandidates, searchCandidates.indexOf(selected),
            provisional, candidateOutcomes);
        if (option.kind() == MiningApproachChoice.Kind.EXPOSED) {
            miningApproach = option.miningApproach();
            planner.followMiningApproach(miningApproach, MotorSource.AUTONOMOUS,
                Set.of(target));
            setPhase("approaching_mining_target", nowNanos);
            return;
        }
        if (excavationServiceAnchor == null) {
            excavationServiceAnchor = client.player.getBlockPos().toImmutable();
        }
        reactiveExcavationUsed = true;
        excavationStepFeet = null;
        queuedExcavationFeet = null;
        rejectedExcavationSteps.clear();
        if (tryDirectResourceStance(client, planner, nowNanos)) return;
        if (option.kind() == MiningApproachChoice.Kind.UPPER_ENTRY) {
            excavationStaging = option.entry();
            planner.followPatchAccess(option.access(), protectedActivePatchBlocks());
            setPhase("approaching_excavation_column", nowNanos);
            return;
        }
        beginNextReactiveExcavation(client, planner, replay, bus, nowNanos);
    }

    private void monitorMiningApproach(
        MinecraftClient client, PlannerPort planner, MotorProgramReplay replay,
        MotorIntentBus bus, long nowNanos
    ) {
        if ("concept_final_resource_stance".equals(selectionStrategy)
            && !recordApproachBreaks(planner,nowNanos)) return;
        String plannerState = planner.status().has("state") ? planner.status().get("state").getAsString() : "";
        if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            if ("active_patch_local_approach".equals(selectionStrategy) && target != null)
                failedLocalResources.put(target, client.player.getBlockPos().toImmutable());
            miningApproach = null;
            resetTargetForRetry(nowNanos);
            return;
        }
        if (!"succeeded".equals(plannerState)) return;
        planner.cancel("mining_approach_arrived");
        // Planned geometry is provisional: the real eye must still acquire the exact target.
        Optional<Vec3d> aim = NativeTargeting.findVisibleAimPointFromCurrentEye(client, target, miningApproach.aim(), null);
        if (aim.isEmpty() || !currentlyAccepted(client, target,
            Registries.BLOCK.getId(client.world.getBlockState(target).getBlock()).getPath())) {
            // Keep the failed patch attempted. Clearing all history here reselected the same rejected stance forever.
            if (target != null) failedLocalResources.put(target, client.player.getBlockPos().toImmutable());
            miningApproach = null;
            resetTargetForRetry(nowNanos);
            return;
        }
        miningApproach = new PlannerPort.MiningApproach(target, client.player.getBlockPos(),
            aim.get(), client.player.isSubmergedInWater(), client.player.isSwimming(), miningApproach.route());
        if (isGravelRequest() && miningApproach.submerged() && shouldEscalateToDoor(activePatchId)
            && !gravelDoorReady && !gravelDoorAttemptedPatches.contains(activePatchId)
            && beginGravelDoorPlacement(client, planner, replay, bus, nowNanos)) return;
        beginTargetBreak(client, replay, bus, nowNanos);
    }

    private static boolean isBuriedPatch(List<BlockSearch.Candidate> candidates) {
        return !candidates.isEmpty()
            && candidates.stream().allMatch(candidate -> integerMetadata(candidate, "air_neighbors") <= 0);
    }

    private void beginReactiveResourceApproach(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        BlockSearch.Candidate representative,
        List<BlockSearch.Candidate> patchCandidates,
        long nowNanos
    ) {
        target = representative.coord();
        originalBlock = client.world.getBlockState(target).getBlock();
        selectionStrategy = "reactive_single_patch_excavation";
        if (excavationServiceAnchor == null) {
            excavationServiceAnchor = client.player.getBlockPos().toImmutable();
        }
        reactiveExcavationUsed = true;
        excavationStepFeet = null;
        queuedExcavationFeet = null;
        rejectedExcavationSteps.clear();
        excavationVisits.clear();
        candidateOutcomes.put(target, "SELECTED_REACTIVE_PATCH_EXCAVATION");
        NativeTargeting.InteractionStance provisional = new NativeTargeting.InteractionStance(
            client.player.getBlockPos(), target, Vec3d.ofCenter(target));
        rankingDecisions.recordDecision(client.world.getTime(), requestedBlock, requested, collected,
            client.player.getBlockPos(), searchCandidates, searchCandidates.indexOf(representative),
            provisional, candidateOutcomes);

        if (tryDirectResourceStance(client, planner, nowNanos)) return;
        if (trySurfaceColumn(client, planner, nowNanos)) return;
        setPhase("planning_excavation_column", nowNanos);
        planExcavationColumn(client, planner, replay, bus, nowNanos);
    }

    private void planExcavationColumn(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        if (tryDirectResourceStance(client, planner, nowNanos)) return;
        List<BlockPos> stagingCandidates = ResourceTravelHierarchy.stagingCandidates(client, target);
        excavationStaging = planner.findReachableGroundGoal(client, stagingCandidates).orElse(null);
        if (planner.planningPending()) return;
        if (excavationStaging != null && !excavationStaging.equals(client.player.getBlockPos())) {
            planner.goToGroundOnly(Vec3d.ofBottomCenter(excavationStaging), MotorSource.AUTONOMOUS, 0.35);
            setPhase("approaching_excavation_column", nowNanos);
            return;
        }
        beginNextReactiveExcavation(client, planner, replay, bus, nowNanos);
    }

    private SurfaceDigDownApproach.World columnWorld(MinecraftClient client) {
        return new SurfaceDigDownApproach.World() {
            public boolean loaded(BlockPos p) {
                return !client.world.isOutOfHeightLimit(p) && client.world.isChunkLoaded(p);
            }
            public boolean hazardous(BlockPos p) {
                return client.world.getFluidState(p).isIn(FluidTags.LAVA)
                    || com.wavy.andynative.planner.BlockSupportChecks.classify(client, p).hazardous();
            }
            public boolean clear(BlockPos p) {
                var block = client.world.getBlockState(p);
                return block.getFluidState().isEmpty()
                    && block.getCollisionShape(client.world, p).isEmpty();
            }
            public boolean support(BlockPos p) {
                return com.wavy.andynative.planner.BlockSupportChecks.isSafeSolidSupport(client, p);
            }
            public boolean breakable(BlockPos p) {
                return NativeTargeting.isSafeNaturalBreakable(client, p);
            }
            public boolean wet(BlockPos p) {
                return !client.world.getFluidState(p).isEmpty();
            }
        };
    }

    private boolean trySurfaceColumn(MinecraftClient client, PlannerPort planner, long nowNanos) {
        if (!isGravelRequest() || target == null || !attemptedSurfaceColumns.add(target.toImmutable())) return false;
        var inspected = inspectSurfaceColumn(client, target, surfaceMarker(client, target), protectedActivePatchBlocks());
        if (inspected.isEmpty()) return false;
        startSurfaceColumn(client, planner, inspected.get(), nowNanos);
        return true;
    }

    private static BlockPos surfaceMarker(MinecraftClient client, BlockPos ore) {
        return new BlockPos(ore.getX(), client.world.getTopY(
            net.minecraft.world.Heightmap.Type.MOTION_BLOCKING_NO_LEAVES,
            ore.getX(), ore.getZ()), ore.getZ());
    }

    private Optional<SurfaceDigDownApproach.Plan> inspectSurfaceColumn(
        MinecraftClient client, BlockPos resource, BlockPos marker, Set<BlockPos> protectedBlocks
    ) {
        var world = columnWorld(client);
        if (finishAtDrop && "diamond_ore".equals(requestedBlock)) {
            return SurfaceDigDownApproach.inspectDiamond(resource, marker, protectedBlocks, world);
        }
        return isOreRequest()
            ? SurfaceDigDownApproach.inspectIron(resource, marker, protectedBlocks, world)
            : SurfaceDigDownApproach.inspect(resource, marker, protectedBlocks, world);
    }

    private void startSurfaceColumn(MinecraftClient client, PlannerPort planner, SurfaceDigDownApproach.Plan plan,
        long nowNanos) {
        surfaceColumn = plan;
        BlockPos marker = plan.surface();
        surfaceColumnAttempts++;
        if (excavationServiceAnchor == null) excavationServiceAnchor = client.player.getBlockPos().toImmutable();
        reactiveExcavationUsed = true;
        excavationStepFeet = null;
        queuedExcavationFeet = null;
        rejectedExcavationSteps.clear();
        excavationVisits.clear();
        selectionStrategy = "surface_run_then_digdown";
        candidateOutcomes.put(target, "SURFACE_RUN_THEN_DIGDOWN:" + marker);
        LOGGER.info("resource macro run({}, {}) -> digdown({}, {}), target={}",
            client.player.getBlockPos(), marker, marker.getY(), surfaceColumn.landing().getY(), target);
        planner.cancel("surface_column_macro_selected");
        setPhase("planning_surface_column", nowNanos);
    }

    private void planSurfaceColumnRun(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        if (acquireColumnResource(client, planner, replay, bus, nowNanos)) return;
        // Reuse the bounded primitive RUN search (one marker, 2,048 expansions).
        // Execute its returned route directly, rather than starting a second A* query.
        var access = planner.planSurfaceAccess(client, List.of(surfaceColumn.surface()), protectedActivePatchBlocks());
        if (planner.planningPending()) return;
        if (access.isEmpty()) {
            fallbackSurfaceColumn(client, planner, replay, bus, nowNanos, "surface_run_unavailable");
            return;
        }
        planner.followPatchAccess(access.get(), protectedActivePatchBlocks());
        setPhase("approaching_surface_column", nowNanos);
    }

    private boolean acquireColumnResource(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        // One nearby resource, not another broad patch/ray scan before every RUN planning slice.
        if (target == null || surfaceColumn == null
            || isOreRequest() && !client.player.getBlockPos().equals(surfaceColumn.landing())
            || client.player.getEyePos().squaredDistanceTo(Vec3d.ofCenter(target))
                > Math.pow(client.player.getBlockInteractionRange() + 0.9, 2)) return false;
        // Reuse visible-first acquisition, replay, and pickup verification. Shaft plants
        // stay with the existing digdown motor, so clearing grass cannot disconnect descent.
        return tryLocalResourceAcquisition(client, planner, replay, bus, nowNanos, List.of(target), false);
    }

    private void monitorSurfaceColumn(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        if (acquireColumnResource(client, planner, replay, bus, nowNanos)) return;
        String routeState = planner.status().get("state").getAsString();
        if (Set.of("failed", "cancelled").contains(routeState)) {
            fallbackSurfaceColumn(client, planner, replay, bus, nowNanos, "surface_run_" + routeState);
            return;
        }
        if (!"succeeded".equals(routeState)) return;
        if (surfaceColumn == null || !client.player.isOnGround()
            || !client.player.getBlockPos().equals(surfaceColumn.surface())) {
            fallbackSurfaceColumn(client, planner, replay, bus, nowNanos, "surface_marker_not_reached");
            return;
        }
        // Validate again after travel; world changes must not authorize a now-dangerous shaft.
        var inspected = inspectSurfaceColumn(client, target, surfaceColumn.surface(),
            protectedActivePatchBlocks());
        if (inspected.isEmpty()) {
            fallbackSurfaceColumn(client, planner, replay, bus, nowNanos, "surface_column_changed");
            return;
        }
        surfaceColumn = inspected.get();
        planner.cancel("surface_marker_reached");
        resourceDigDown.startPlannedColumn(surfaceColumn.surface(), surfaceColumn.landing(),
            MotorSource.AUTONOMOUS, surfaceColumn.breaks());
        columnProgressNanos = nowNanos;
        columnProgressFeet = client.player.getBlockPos().toImmutable();
        columnProgressFloor = client.world.getBlockState(columnProgressFeet.down()).getBlock();
        setPhase("digging_resource_column", nowNanos);
    }

    private void monitorResourceColumnDig(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos) {
        if (acquireColumnResource(client, planner, replay, bus, nowNanos)) return;
        if (surfaceColumn == null || target == null || nowNanos - phaseStartedNanos > BREAK_TIMEOUT) {
            fallbackSurfaceColumn(client, planner, replay, bus, nowNanos, "column_dig_timeout");
            return;
        }
        var world = columnWorld(client);
        BlockPos feet = client.player.getBlockPos();
        Block floor = client.world.getBlockState(feet.down()).getBlock();
        if (!feet.equals(columnProgressFeet) || floor != columnProgressFloor) {
            columnProgressFeet = feet.toImmutable();
            columnProgressFloor = floor;
            columnProgressNanos = nowNanos;
        } else if (nowNanos - columnProgressNanos > Duration.ofSeconds(12).toNanos()) {
            fallbackSurfaceColumn(client, planner, replay, bus, nowNanos, "column_no_progress");
            return;
        }
        // Initial inspection covered the entire shaft; refresh the next few layers cheaply.
        for (int y = Math.max(target.getY() - 1, feet.getY() - 5); y <= Math.min(surfaceColumn.surface().getY(),
            client.player.getBlockPos().getY() + 1); y++) {
            BlockPos p = new BlockPos(target.getX(), y, target.getZ());
            for (BlockPos checked : List.of(p, p.north(), p.south(), p.east(), p.west())) {
                if (!world.loaded(checked) || world.hazardous(checked) || isOreRequest() && world.wet(checked)) {
                    fallbackSurfaceColumn(client, planner, replay, bus, nowNanos, "column_hazard_changed");
                    return;
                }
            }
            if (y > target.getY() && y < surfaceColumn.surface().getY() && !world.clear(p)
                && (!surfaceColumn.breaks().contains(p) || !world.breakable(p))) {
                fallbackSurfaceColumn(client, planner, replay, bus, nowNanos, "column_edit_changed");
                return;
            }
        }
        resourceDigDown.tick(client, bus); // reuse NativeDigDownTask -> DigDownFunction, including plant policy
        if (resourceDigDown.consumeStatusChanged()) statusChanged = true;
        String digState = resourceDigDown.status().get("state").getAsString();
        if (Set.of("failed", "cancelled").contains(digState)) {
            fallbackSurfaceColumn(client, planner, replay, bus, nowNanos, "column_dig_" + digState);
        } else if ("succeeded".equals(digState)
            && (client.player.isOnGround() || client.player.isSwimming())
            && !acquireColumnResource(client, planner, replay, bus, nowNanos)) {
            fallbackSurfaceColumn(client, planner, replay, bus, nowNanos, "column_landed_local_approach");
        }
    }

    private void fallbackSurfaceColumn(MinecraftClient client, PlannerPort planner,
        MotorProgramReplay replay, MotorIntentBus bus, long nowNanos, String why) {
        resourceDigDown.cancel(bus, why);
        planner.cancel(why);
        boolean startedIronDig = isOreRequest() && "digging_resource_column".equals(phase) && surfaceColumn != null;
        if (startedIronDig) {
            var world = columnWorld(client);
            approachBreaksUsed += (int) surfaceColumn.breaks().stream()
                .filter(pos -> world.loaded(pos) && world.clear(pos)).count();
        }
        surfaceColumn = null;
        surfaceColumnFallbacks++;
        selectionStrategy = "reactive_single_patch_excavation";
        LOGGER.info("resource surface shortcut fallback={} target={}", why, target);
        if (startedIronDig && client.player.isOnGround()) {
            beginNextReactiveExcavation(client, planner, replay, bus, nowNanos);
            return;
        }
        setPhase("planning_excavation_column", nowNanos);
        planExcavationColumn(client, planner, replay, bus, nowNanos); // reuse the ordinary approach fallback
    }

    private void monitorExcavationColumn(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().has("state") ? planner.status().get("state").getAsString() : "";
        if (!recordApproachBreaks(planner, nowNanos)) return;
        if (!"succeeded".equals(plannerState) && !"failed".equals(plannerState)
            && !"cancelled".equals(plannerState)) return;
        if (!"succeeded".equals(plannerState) && isOreRequest()) {
            planner.cancel("ore_upper_entry_failed");
            routeRejected++;
            resetTargetForRetry(nowNanos);
            return;
        }
        // A failed surface approach is not a resource failure. Start the same
        // feedback excavation from the authoritative current position.
        planner.cancel("excavation_column_resolved");
        approachRouteBreaksObserved = 0;
        beginNextReactiveExcavation(client, planner, replay, bus, nowNanos);
    }

    private void monitorReactiveExcavation(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().has("state") ? planner.status().get("state").getAsString() : "";
        if (!recordApproachBreaks(planner, nowNanos)) return;
        if ("failed".equals(plannerState) || "cancelled".equals(plannerState)) {
            if (excavationStepFeet != null) rejectedExcavationSteps.add(excavationStepFeet);
            routeRejected++;
            excavationStepFeet = null;
            queuedExcavationFeet = null;
            approachRouteBreaksObserved = 0;
            beginNextReactiveExcavation(client, planner, replay, bus, nowNanos);
            return;
        }
        if (!"succeeded".equals(plannerState)) return;
        planner.cancel("reactive_excavation_step_complete");
        approachRouteBreaksObserved = 0;
        BlockPos observedFeet = com.wavy.andynative.planner.NativeMotorPlanner.playerFeet(client);
        excavationVisits.merge(observedFeet, 1, Integer::sum);
        boolean arrivedAsExpected = reactiveStepMadeProgress(excavationStepStartFeet, excavationStepFeet, observedFeet);
        if (arrivedAsExpected) excavationStepCount++;
        if (!arrivedAsExpected && excavationStepFeet != null) rejectedExcavationSteps.add(excavationStepFeet);
        excavationStepFeet = null;
        if (!arrivedAsExpected) queuedExcavationFeet = null;
        beginNextReactiveExcavation(client, planner, replay, bus, nowNanos);
    }

    private boolean recordApproachBreaks(PlannerPort planner, long nowNanos) {
        if (!isOreRequest()) return true;
        JsonObject plannerStatus = planner.status();
        int completed = plannerStatus.has("completed_breaks")
            ? plannerStatus.get("completed_breaks").getAsInt() : 0;
        approachBreaksUsed += Math.max(0, completed - approachRouteBreaksObserved);
        approachRouteBreaksObserved = completed;
        if (approachBreaksUsed <= approachBreakBudget) return true;
        if (target != null) candidateOutcomes.put(target, "ORE_APPROACH_BREAK_BUDGET_EXCEEDED:"
            + approachBreaksUsed + "/" + approachBreakBudget);
        routeRejected++;
        planner.cancel("ore_approach_break_budget_exceeded");
        resetTargetForRetry(nowNanos);
        return false;
    }

    private void monitorServiceAnchorReturn(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        String plannerState = planner.status().has("state")
            ? planner.status().get("state").getAsString()
            : "";
        if (!"succeeded".equals(plannerState)
            && !"failed".equals(plannerState)
            && !"cancelled".equals(plannerState)) return;
        if ("succeeded".equals(plannerState)) {
            planner.cancel("collect_blocks_service_anchor_reached");
            bus.release(MotorSource.AUTONOMOUS);
            state = "succeeded";
            reason = pendingSuccessReason + "_and_returned";
            setPhase("succeeded", nowNanos);
            return;
        }
        if (!serviceReturnFallback && excavationServiceAnchor != null) {
            // Terrain may have changed during mining. Permit one ordinary
            // dig/place-capable recovery only after the preferred no-dig
            // return route has failed.
            serviceReturnFallback = true;
            planner.goToPreserving(
                Vec3d.ofBottomCenter(excavationServiceAnchor),
                MotorSource.AUTONOMOUS,
                0.45,
                Set.of()
            );
            setPhase("returning_to_service_anchor", nowNanos);
            return;
        }
        fail(planner, replay, bus, "SERVICE_ANCHOR_RETURN_FAILED", nowNanos);
    }

    private boolean tryDirectResourceStance(MinecraftClient client, PlannerPort planner, long nowNanos) {
        if (!planner.prefersDirectStanceTravel() || target == null) return false;
        var stance = com.wavy.andynative.planner.BlockInteractionGoal.constructibleStance(
            client, target, protectedActivePatchBlocks());
        if (stance.isEmpty()) return false;
        var chosen=stance.get();
        if (isOreRequest() && approachOnly == null) {
            approachBreakBudget=MiningApproachChoice.breakBudget(MiningApproachChoice.MAX_APPROACH_BREAKS,
                remainingToolDurability(client,BlockSearch.Family.ORE),Math.max(1,requested-collected));
            approachBreaksUsed=approachRouteBreaksObserved=0;
        }
        miningApproach=new PlannerPort.MiningApproach(target,chosen.feet(),chosen.aim(),
            chosen.submerged(),chosen.swimming(),chosen.route());
        selectionStrategy="concept_final_resource_stance";
        if (chosen.submerged() || chosen.swimming()) {
            prepareManagedDive(client);
            planner.goToPreserving(Vec3d.ofBottomCenter(chosen.feet()),MotorSource.AUTONOMOUS,.18,
                protectedActivePatchBlocks());
        } else planner.goToStancePreserving(com.wavy.andynative.planner.QuantizedStanceGoal.aboveSupport(
            chosen.feet().down(),Vec3d.ofBottomCenter(chosen.feet()),.18,true,true),
            MotorSource.AUTONOMOUS,protectedActivePatchBlocks());
        setPhase("approaching_mining_target",nowNanos);
        return true;
    }

    private void beginNextReactiveExcavation(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        if (target == null || !currentlyAccepted(client, target,
            Registries.BLOCK.getId(client.world.getBlockState(target).getBlock()).getPath())) {
            refreshSearchCandidates();
            resetTargetForRetry(nowNanos);
            return;
        }
        Optional<Vec3d> aim = NativeTargeting.findVisibleAimPointFromCurrentEye(
            client, target, Vec3d.ofCenter(target), null);
        if (aim.isPresent()) {
            beginAcquiredTarget(client, aim.get(), "reactive_excavation_acquired", planner, replay, bus, nowNanos);
            return;
        }

        BlockPos feet = com.wavy.andynative.planner.NativeMotorPlanner.playerFeet(client);
        if (excavationVisits.getOrDefault(feet, 0) >= 3
            || isOreRequest() && approachBreaksUsed >= approachBreakBudget) {
            candidateOutcomes.put(target, isOreRequest() && approachBreaksUsed >= approachBreakBudget
                ? "ORE_APPROACH_BREAK_BUDGET_EXHAUSTED"
                : "RESOURCE_APPROACH_CYCLE");
            routeRejected++;
            planner.cancel("resource_approach_limit");
            resetTargetForRetry(nowNanos);
            return;
        }
        Set<BlockPos> protectedBlocks = protectedActivePatchBlocks();
        BlockPos next = ResourceTravelHierarchy.nextExcavationStep(
            client, feet, target, excavationStepCount, queuedExcavationFeet,
            rejectedExcavationSteps, protectedBlocks);
        if (next == null) {
            candidateOutcomes.put(target, "REACTIVE_EXCAVATION_NO_SAFE_ADJACENT_STEP");
            routeRejected++;
            resetTargetForRetry(nowNanos);
            return;
        }
        excavationStepFeet = next.toImmutable();
        excavationStepStartFeet = feet.toImmutable();
        queuedExcavationFeet = ResourceTravelHierarchy.continuationAfter(
            next, target, excavationStepCount, protectedBlocks);
        List<BlockPos> continuationCells = queuedExcavationFeet == null
            ? List.of()
            : List.of(queuedExcavationFeet, queuedExcavationFeet.up());
        planner.goToTacticalStepPreserving(
            new PlannerPort.TacticalStepGoal(excavationStepFeet, continuationCells),
            MotorSource.AUTONOMOUS,
            protectedBlocks
        );
        approachRouteBreaksObserved = 0;
        setPhase("excavating_toward_resource", nowNanos);
    }

    private void beginAcquiredTarget(
        MinecraftClient client,
        Vec3d aim,
        String source,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        BlockPos feet = com.wavy.andynative.planner.NativeMotorPlanner.playerFeet(client);
        var start = new com.wavy.andynative.planner.VoxelRoutePlanner.RouteStep(
            feet,
            com.wavy.andynative.planner.VoxelRoutePlanner.Move.START,
            List.of(),
            List.of()
        );
        var route = new com.wavy.andynative.planner.VoxelRoutePlanner.Result(
            com.wavy.andynative.planner.VoxelRoutePlanner.Status.FOUND,
            List.of(start), 0, 0.0, source);
        miningApproach = new PlannerPort.MiningApproach(
            target, feet, aim, client.player.isSubmergedInWater(), client.player.isSwimming(), route);
        if (approachOnly != null) planner.observeResourceApproachRoute(route);
        if (miningApproach.submerged()) prepareManagedDive(client);
        candidateOutcomes.put(target, "TARGET_ACQUIRED_AFTER_REACTIVE_EXCAVATION");
        beginTargetBreak(client, replay, bus, nowNanos);
    }

    private Set<BlockPos> protectedActivePatchBlocks() {
        List<BlockPos> members = gravelPatchMembers.getOrDefault(activePatchId, List.of());
        if (!members.isEmpty()) return Set.copyOf(members);
        return target == null ? Set.of() : Set.of(target.toImmutable());
    }

    private void searchLocalWorksiteStone(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        Set<BlockPos> excluded = Set.copyOf(candidateOutcomes.keySet());
        List<NativeTargeting.InteractionTarget> grounded = NativeTargeting.findBlockCandidates(
            client,
            Set.of("stone"),
            5,
            4,
            48,
            excluded
        );
        // Reuse visible-first mining within this worksite, before committing to
        // any generated stance. Support stone retains its separate safe-landing check.
        if (tryLocalResourceAcquisition(client, planner, replay, bus, nowNanos,
            grounded.stream().map(NativeTargeting.InteractionTarget::block).toList(), false)) {
            activePatchId = "starter_stone_worksite";
            selectedPatchRank = 1;
            return;
        }
        NativeTargeting.InteractionTarget selected = grounded.isEmpty()
            ? NativeTargeting.findStarterSupportStone(client).orElse(null) : grounded.getFirst();
        if (selected == null) {
            fail(planner, replay, bus, "NO_SAFE_STONE_INTERACTION_IN_WORKSITE", nowNanos);
            return;
        }
        // Grounding is local and semantic. MotorProgramReplay may run one
        // concrete route to the selected stance, but no global stone ranking
        // or buried-stone A* search participates in this mode.
        target = selected.block();
        originalBlock = client.world.getBlockState(target).getBlock();
        activePatchId = "starter_stone_worksite";
        selectedPatchRank = 1;
        boolean currentSupport = grounded.isEmpty();
        candidateOutcomes.put(target, currentSupport ? "SELECTED_CURRENT_SUPPORT_STONE" : "SELECTED_CONCEPT_GROUNDED_EXPOSED_STONE");
        inventoryBefore = countAcceptedDrops(client);
        inventoryFloor = inventoryBefore;
        inventoryObserved = inventoryBefore;
        preBreakDropEntities = snapshotMatchingDropEntities(client);
        localItemPickup.reset();
        JsonObject program = NativeCommandPrograms.breakBlock(
            target,
            selected.stance(),
            false,
            "starter pack mine concept-grounded exposed stone"
        );
        if (currentSupport) NativeCommandPrograms.bindCurrentSupportViewpoint(program,
            new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ()), target);
        replay.load(program);
        replay.start(bus);
        setPhase("breaking", nowNanos);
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
                    prepareManagedDive(client);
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
        JsonObject program = miningApproach != null
            ? NativeCommandPrograms.breakBlockFromCurrentPosition(target, miningApproach.aim(),
                "!collectBlocks(\"" + requestedBlock + "\", " + requested + ")")
            : selectedGravelApproach == null
            ? NativeCommandPrograms.breakBlock(
                target,
                "!collectBlocks(\"" + requestedBlock + "\", " + requested + ")"
            )
            : NativeCommandPrograms.breakBlock(
                target,
                selectedGravelApproach.stance(),
                selectedGravelApproach.submerged(),
                "!collectBlocks(\"" + requestedBlock + "\", " + requested + ")"
            );
        replay.load(approachOnly == null ? program : approachOnly.approachProgram(program));
        replay.start(bus);
        setPhase(approachOnly == null ? "breaking" : "preparing_resource_interaction", nowNanos);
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
            if (target != null) {
                candidateOutcomes.put(target, "DEFERRED_BREAK_FAILED:" + replayReason);
                BlockPos currentFeet = client.player.getBlockPos();
                // Residual steering can carry a local harvester across a cell
                // boundary after replay binds its viewpoint. The failed aim
                // belonged to the old cell, not the newly reached stance.
                BlockPos failedFeet = localHarvestOnly && miningApproach != null
                    && "MINING_APPROACH_DISPLACED".equals(replayReason)
                    ? miningApproach.feet() : currentFeet;
                failedLocalResources.put(target, failedFeet.toImmutable());
            }
            resetTargetForRetry(nowNanos);
            return;
        }
        if (!"succeeded".equals(replayState)) return;
        if (approachOnly != null) {
            if (!"ready_to_mine".equals(replay.status().get("reason").getAsString())) {
                fail(planner, replay, bus, "GETTO_TARGET_NOT_ACQUIRED", nowNanos);
                return;
            }
            // Target remains intact; no collection, pickup, or service-anchor return follows.
            planner.endResourceApproachDuty("succeeded", "ready_to_mine");
            planner.cancel("resource_approach_complete");
            replay.cancel(bus, planner, "resource_approach_complete");
            bus.release(MotorSource.AUTONOMOUS);
            state = "succeeded";
            reason = "ready_to_mine";
            setPhase("ready_to_mine", nowNanos);
            return;
        }
        inventoryObserved = countAcceptedDrops(client);
        inventoryFloor = Math.min(inventoryFloor, inventoryObserved);
        if (pickupInventoryEvidence(inventoryBefore, inventoryFloor, inventoryObserved, trackedDropUuid != null)) {
            confirmCollected(client, planner, bus, nowNanos);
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
            confirmCollected(client, planner, bus, nowNanos);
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
            if (directPickupFirst && localItemPickup.tick(client, drop, planner, bus, nowNanos)) {
                pickupStrategy = "direct_item_run";
                setPhase("collecting_drop", nowNanos);
                return;
            }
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
                if (planner.planningPending()) {
                    nextPickupSearchNanos = nowNanos;
                    return;
                }
                if (pickupStance.isPresent()) {
                    beginPickupNavigation(
                        planner,
                        pickupStance.get(),
                        recovery ? "item_entity_recovery" : "item_entity",
                        nowNanos,
                        BlockPos.ofFloored(drop.getEntityPos())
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
            Optional<BlockPos> fallback = trackedDropPosition == null
                ? NativeTargeting.findPlannerReachableFallenDropStance(
                    client,
                    planner,
                    target,
                    DROP_FALLBACK_DEPTH
                )
                : NativeTargeting.findPlannerReachablePickupStance(
                    client,
                    planner,
                    trackedDropPosition,
                    true
                );
            if (planner.planningPending()) {
                nextPickupSearchNanos = nowNanos;
                return;
            }
            if (fallback.isPresent()) {
                beginPickupNavigation(
                    planner,
                    fallback.get(),
                    trackedDropPosition == null ? "gravity_fallback" : "last_observed_item_entity",
                    nowNanos,
                    trackedDropPosition == null ? target : BlockPos.ofFloored(trackedDropPosition)
                );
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
            confirmCollected(client, planner, bus, nowNanos);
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
        Optional<ItemEntity> liveDrop = findProducedDropEntity(client);
        liveDrop.ifPresent(this::observeDrop);
        if (pickupArrivalRecovery.tick(client, liveDrop.orElse(null), planner, bus, nowNanos)) {
            pickupStrategy = "arrival_item_run";
            return;
        }
        if ("direct_item_run".equals(pickupStrategy)) {
            if (liveDrop.isPresent() && localItemPickup.tick(client, liveDrop.get(), planner, bus, nowNanos)) return;
            bus.release(MotorSource.AUTONOMOUS);
            pickupStrategy = "direct_item_run_fallback";
            nextPickupSearchNanos = 0L;
            setPhase("locating_drop", nowNanos);
            return;
        }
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
        resourceDigDown.cancel(bus, why);
        surfaceColumn = null;
        replay.cancel(bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        state = "interrupted";
        reason = why;
        setPhase("interrupted", System.nanoTime());
        if (approachOnly != null) planner.endResourceApproachDuty("interrupted", why);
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

    private static int countInventoryItem(MinecraftClient client, String itemPath) {
        int count = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (!stack.isEmpty()
                && itemPath.equals(Registries.ITEM.getId(stack.getItem()).getPath())) {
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
        long nowNanos,
        BlockPos itemVoxel
    ) {
        pickupArrivalRecovery.reset();
        pickupStrategy = strategy;
        var protectedRoute = new java.util.HashSet<>(portalProtected);
        if (itemVoxel != null) protectedRoute.add(itemVoxel);
        planner.goToPreserving(Vec3d.ofBottomCenter(pickupFeet), MotorSource.AUTONOMOUS, 0.65, protectedRoute);
        setPhase("collecting_drop", nowNanos);
    }

    private void confirmCollected(
        MinecraftClient client,
        PlannerPort planner,
        MotorIntentBus bus,
        long nowNanos
    ) {
        collected++;
        failedLocalResources.clear();
        failedPatchContinuation = "";
        if (portalDirtAnchor != null) {
            planner.cancel("portal_dirt_drop_confirmed");
            bus.release(MotorSource.AUTONOMOUS);
            target = null;
            resetPickupTracking();
            setPhase("searching", nowNanos);
            return;
        }
        if (localWorksiteStoneMode) {
            searchPasses = 0;
            planner.cancel("starter_worksite_stone_drop_confirmed");
            bus.release(MotorSource.AUTONOMOUS);
            if (collected >= requested) {
                state = "succeeded";
                reason = "requested_worksite_stone_collected";
                setPhase("succeeded", nowNanos);
                return;
            }
            target = null;
            originalBlock = null;
            excavationApproach = null;
            resetPickupTracking();
            setPhase("searching", nowNanos);
            return;
        }
        boolean repeatActive = !repeatUntilItem.isBlank();
        if (target != null) {
            if (BlockSearch.Target.of(requestedBlock, acceptedBlocks).family() == BlockSearch.Family.GRAVEL) {
                if (repeatActive) {
                    updateGravelCandidatesAfterBreak(client, target);
                } else {
                    // A standalone collection may be followed by unrelated work;
                    // leave no stale falling-gravel topology behind.
                    selectedPatchRank = 0;
                    refreshSearchCandidates();
                }
            } else {
                allSearchCandidates = BlockSearchInference.afterSuccessfulBreak(
                    SEARCH_OPTIONS,
                    allSearchCandidates,
                    target,
                    activePatchId,
                    pos -> client.world.isChunkLoaded(pos) && client.world.getBlockState(pos).isAir()
                );
                gravelPatchPage = 0;
                searchCandidates = com.wavy.andynative.search.MiningPatchPage.select(allSearchCandidates, 0);
                searchCandidateIndex = 0;
                candidateOutcomes.clear();
                // A successful edit changes the active patch's topology. It is
                // now new work and must be reconsidered before another patch.
                reopenPatchAfterSuccessfulBreak(attemptedPatchIds, activePatchId);
            }
        }
        searchRefreshAllowed = true;
        searchPasses = 0;
        evaluatedOrePatchIds.clear();
        oreApproachOptions.clear();
        approachBreakBudget = Integer.MAX_VALUE;
        approachBreaksUsed = 0;
        approachRouteBreaksObserved = 0;
        excavationVisits.clear();
        planner.cancel("collect_blocks_drop_confirmed");
        bus.release(MotorSource.AUTONOMOUS);
        if (repeatActive) {
            repeatAttempts++;
            repeatObserved = countInventoryItem(client, repeatUntilItem);
            if (repeatObserved >= repeatUntilCount) {
                finishSuccessfulCollection(
                    client, planner, bus, nowNanos, "repeat_until_item_collected");
                return;
            }
            if (repeatAttempts >= repeatMaxAttempts) {
                failWithoutReplay(
                    "REPEAT_UNTIL_ITEM_NOT_OBTAINED:item=" + repeatUntilItem
                        + ":attempts=" + repeatAttempts,
                    nowNanos
                );
                return;
            }
            target = null;
            originalBlock = null;
            excavationApproach = null;
            selectedGravelApproach = null;
            resetPickupTracking();
            setPhase("searching", nowNanos);
            return;
        }
        if (collected >= requested) {
            finishSuccessfulCollection(
                client, planner, bus, nowNanos, "requested_blocks_collected");
            return;
        }
        target = null;
        originalBlock = null;
        excavationApproach = null;
        selectedGravelApproach = null;
        resetPickupTracking();
        setPhase("searching", nowNanos);
    }

    private void finishSuccessfulCollection(
        MinecraftClient client,
        PlannerPort planner,
        MotorIntentBus bus,
        long nowNanos,
        String successReason
    ) {
        resetPickupTracking();
        pendingSuccessReason = successReason;
        if (!finishAtDrop && shouldReturnToServiceAnchor(
            reactiveExcavationUsed,
            excavationServiceAnchor,
            client.player.getBlockPos()
        )) {
            serviceReturnFallback = false;
            planner.goToGroundOnly(
                Vec3d.ofBottomCenter(excavationServiceAnchor),
                MotorSource.AUTONOMOUS,
                0.45
            );
            setPhase("returning_to_service_anchor", nowNanos);
            return;
        }
        state = "succeeded";
        reason = successReason;
        setPhase("succeeded", nowNanos);
    }

    /** Falling gravel only invalidates its edited column and immediate
     * frontier. Keep the ranked patch, revalidate it lazily against the live
     * world, and defer a full radius scan until this cache is exhausted. */
    private void updateGravelCandidatesAfterBreak(MinecraftClient client, BlockPos broken) {
        BlockSearch.Candidate previous = allSearchCandidates.stream()
            .filter(candidate -> candidate.coord().equals(broken))
            .findFirst().orElse(null);
        List<BlockSearch.Candidate> inferred = BlockSearchInference.afterSuccessfulBreak(
            SEARCH_OPTIONS,
            allSearchCandidates,
            broken,
            activePatchId,
            pos -> client.world.isChunkLoaded(pos) && client.world.getBlockState(pos).isAir()
        );
        List<BlockSearch.Candidate> updated = new ArrayList<>(inferred);
        if (previous != null && currentlyAccepted(client, broken,
            Registries.BLOCK.getId(client.world.getBlockState(broken).getBlock()).getPath())) {
            // Another gravel block fell into the mined coordinate.
            updated.add(previous);
        }
        allSearchCandidates = BlockSearchInference.preferPatch(updated, activePatchId);
        gravelPatchPage = 0;
        searchCandidates = com.wavy.andynative.search.MiningPatchPage.select(allSearchCandidates, 0);
        searchCandidateIndex = 0;
        candidateOutcomes.clear();
        reopenPatchAfterSuccessfulBreak(attemptedPatchIds, activePatchId);
        List<BlockPos> members = new ArrayList<>(
            gravelPatchMembers.getOrDefault(activePatchId, List.of()).stream()
                .filter(pos -> currentlyAccepted(client, pos,
                    Registries.BLOCK.getId(client.world.getBlockState(pos).getBlock()).getPath()))
                .toList()
        );
        if (previous != null && !members.contains(broken)
            && currentlyAccepted(client, broken,
                Registries.BLOCK.getId(client.world.getBlockState(broken).getBlock()).getPath())) {
            members.add(broken.toImmutable());
        }
        gravelPatchMembers.put(activePatchId, List.copyOf(members));
        selectionStrategy = "persistent_gravel_patch";
    }

    static boolean shouldReturnToServiceAnchor(
        boolean reactiveExcavationUsed,
        BlockPos serviceAnchor,
        BlockPos currentFeet
    ) {
        return reactiveExcavationUsed
            && serviceAnchor != null
            && currentFeet != null
            && !currentFeet.equals(serviceAnchor);
    }

    static boolean reactiveStepMadeProgress(BlockPos from, BlockPos requested, BlockPos observed) {
        return from != null && requested != null && observed != null
            && !observed.equals(from) && observed.equals(requested);
    }

    static void reopenPatchAfterSuccessfulBreak(Set<String> attemptedPatchIds, String activePatchId) {
        if (activePatchId != null && !activePatchId.isBlank()) {
            attemptedPatchIds.remove(activePatchId);
        }
    }

    static boolean canMineConnectedLogWithoutRouteProbe(
        String requestedBlock,
        int collected,
        String activePatchId,
        BlockSearch.Candidate candidate,
        BlockPos playerFeet,
        NativeTargeting.InteractionStance stance
    ) {
        if (!isAnyLog(requestedBlock) || collected < 1 || activePatchId == null || activePatchId.isBlank()) {
            return false;
        }
        return activePatchId.equals(candidate.metadata().getOrDefault("patch_id", ""))
            && playerFeet.equals(stance.feet());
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
        gravelPatchMembers.clear();
        searchCandidateIndex = 0;
        gravelPatchPage = 0;
        searchRefreshAllowed = false;
        candidateOutcomes.clear();
        attemptedPatchIds.clear();
        evaluatedOrePatchIds.clear();
        oreApproachOptions.clear();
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
        resourceDigDown.cancel("resource_target_retry");
        surfaceColumn = null;
        if (portalDirtAnchor != null && target != null) rejectedPortalDirt.add(target.toImmutable());
        if (target != null && !localWorksiteStoneMode) {
            BlockPos failedTarget = target;
            searchCandidates = searchCandidates.stream()
                .filter(candidate -> !candidate.coord().equals(failedTarget)).toList();
            searchCandidateIndex = 0;
        }
        miningApproach = null;
        excavationStaging = null;
        excavationStepFeet = null;
        queuedExcavationFeet = null;
        rejectedExcavationSteps.clear();
        evaluatedOrePatchIds.clear();
        oreApproachOptions.clear();
        approachBreakBudget = Integer.MAX_VALUE;
        approachBreaksUsed = 0;
        approachRouteBreaksObserved = 0;
        excavationVisits.clear();
        target = null;
        originalBlock = null;
        excavationApproach = null;
        selectedGravelApproach = null;
        resetPickupTracking();
        if (localWorksiteStoneMode) {
            setPhase("searching", nowNanos);
            return;
        }
        setPhase("searching", nowNanos);
    }

    private boolean isGravelRequest() {
        return BlockSearch.Target.of(requestedBlock, acceptedBlocks).family() == BlockSearch.Family.GRAVEL;
    }

    private boolean isOreRequest() {
        return BlockSearch.Target.of(requestedBlock, acceptedBlocks).family() == BlockSearch.Family.ORE;
    }

    private void prepareCandidatePage(MinecraftClient client) {
        searchCandidates = com.wavy.andynative.search.MiningPatchPage.select(allSearchCandidates, gravelPatchPage);
        searchCandidateIndex = 0;
        attemptedPatchIds.clear();
        evaluatedOrePatchIds.clear();
        oreApproachOptions.clear();
        statusChanged = true;
    }

    private boolean advanceCandidatePageOrRefresh(MinecraftClient client) {
        if (com.wavy.andynative.search.MiningPatchPage.hasNext(allSearchCandidates, gravelPatchPage)) {
            gravelPatchPage++;
            prepareCandidatePage(client);
            return true;
        }
        return false;
    }
    static boolean searchPassExhausted(int completedPasses) {
        return completedPasses >= MAX_SEARCH_PASSES_WITHOUT_COLLECTION;
    }

    private void prepareManagedDive(MinecraftClient client) {
        boolean wasManaging = managedDive.isManaging();
        if (!managedDive.begin(client) || wasManaging || !isGravelRequest()) return;
        beginGravelDiveTracking();
    }

    static boolean resourceTravelPhase(String phase) {
        return Set.of("planning_excavation_column", "approaching_excavation_column",
            "excavating_toward_resource", "approaching_mining_target",
            "planning_surface_column", "approaching_surface_column", "digging_resource_column").contains(phase);
    }

    /** Called before water safety, so iron and gravel travel share the dive contract. */
    public synchronized void prepareTravelBreathing(MinecraftClient client) {
        if (!"running".equals(state) || !resourceTravelPhase(phase)
            || client.player == null || client.world == null) return;
        if (client.player.isTouchingWater() || client.player.isSubmergedInWater()) prepareManagedDive(client);
    }

    public synchronized void observeWaterSafety(boolean active) {
        boolean resourceRoute = "running".equals(state)
            && (resourceTravelPhase(phase) || "retreating_to_air".equals(phase));
        waterPatchFailures.observe(active, resourceRoute ? activePatchId : "");
    }

    private boolean rejectWaterInterruptedPatch(MinecraftClient client, PlannerPort planner, MotorProgramReplay replay,
        MotorIntentBus bus, long nowNanos) {
        String rejected = waterPatchFailures.consumeRejected();
        if (rejected.isBlank()) return false;
        waterRejectedBlocks.addAll(gravelPatchMembers.getOrDefault(rejected, List.of()));
        allSearchCandidates.stream().filter(c -> rejected.equals(
            com.wavy.andynative.search.MiningPatchPage.patchId(c)))
            .map(BlockSearch.Candidate::coord).forEach(waterRejectedBlocks::add);
        if (target != null) waterRejectedBlocks.add(target.toImmutable());
        planner.cancel("repeated_water_safety_patch_rejected");
        replay.cancel(bus, planner, "repeated_water_safety_patch_rejected");
        resourceDigDown.cancel(bus, "repeated_water_safety_patch_rejected");
        bus.release(MotorSource.AUTONOMOUS);
        cancelPendingSearch();
        LOGGER.info("resource patch={} rejected after {} separate water safety takeovers",
            rejected, waterPatchFailures.count(rejected));
        if (approachOnly != null) {
            fail(planner, replay, bus, "PINNED_TARGET_REPEATED_WATER_SAFETY", nowNanos);
            return true;
        }
        allSearchCandidates = allSearchCandidates.stream()
            .filter(c -> !waterRejectedBlocks.contains(c.coord())).toList();
        resetTargetForRetry(nowNanos);
        activePatchId = "";
        resetManagedDive();
        routeRejected++;
        gravelPatchPage = 0;
        prepareCandidatePage(client);
        return true;
    }

    private void beginGravelDiveTracking() {
        gravelDiveStartCollected = collected;
        gravelDivePatch = activePatchId;
    }

    private boolean shouldBeginPlannedRetreat(MinecraftClient client) {
        return managedDive.shouldBeginRetreat(client);
    }

    private void beginPlannedRetreat(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        resourceDigDown.cancel(bus, "managed_dive_air_budget_retreat");
        surfaceColumn = null;
        replay.cancel(bus, planner, "managed_dive_air_budget_retreat");
        planner.cancel("managed_dive_air_budget_retreat");
        bus.release(MotorSource.AUTONOMOUS);
        recordGravelDiveSession();
        target = null;
        originalBlock = null;
        selectedGravelApproach = null;
        if (!managedDive.beginRetreat(planner, MotorSource.AUTONOMOUS)) {
            resetTargetForRetry(nowNanos);
            return;
        }
        setPhase("retreating_to_air", nowNanos);
    }

    private void monitorPlannedRetreat(
        MinecraftClient client,
        PlannerPort planner,
        MotorProgramReplay replay,
        MotorIntentBus bus,
        long nowNanos
    ) {
        ManagedDiveController.RetreatProgress progress = managedDive.monitorRetreat(client, planner);
        if (progress == ManagedDiveController.RetreatProgress.BREATHING) {
            planner.cancel("managed_dive_breathing_anchor_reached");
            bus.release(MotorSource.AUTONOMOUS);
            setPhase("recovering_air", nowNanos);
        } else if (progress == ManagedDiveController.RetreatProgress.RELINQUISHED) {
            // The independent quality-air search becomes the emergency owner.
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
        if (!managedDive.finishRecovery(client)) return;
        resetGravelDiveTracking();
        refreshSearchCandidates();
        setPhase("searching", nowNanos);
    }

    private void recordGravelDiveSession() {
        if (!isGravelRequest() || gravelDivePatch.isBlank()) return;
        int yield = Math.max(0, collected - gravelDiveStartCollected);
        gravelSessionYields.computeIfAbsent(gravelDivePatch, ignored -> new java.util.ArrayList<>())
            .add(yield);
        resetGravelDiveTracking();
    }

    private boolean shouldEscalateToDoor(String patchId) {
        return !patchId.isBlank() && GravelCollectionPolicy.shouldUseDoor(
            gravelSessionYields.getOrDefault(patchId, List.of())
        );
    }

    private void resetManagedDive() {
        managedDive.reset();
        resetGravelDiveTracking();
    }

    private void resetGravelDiveTracking() {
        gravelDiveStartCollected = collected;
        gravelDivePatch = "";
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
            boolean wasManaging = managedDive.isManaging();
            managedDive.useBreathingAnchor(client, gravelDoorStation);
            if (!wasManaging) beginGravelDiveTracking();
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
            prepareManagedDive(client);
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
        pickupArrivalRecovery.reset();
        localItemPickup.reset();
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
        resourceDigDown.cancel(bus, why);
        surfaceColumn = null;
        planner.cancel(why);
        replay.cancel(bus, planner, why);
        bus.release(MotorSource.AUTONOMOUS);
        failWithoutReplay(why, nowNanos);
        if (approachOnly != null) planner.endResourceApproachDuty("failed", why);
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

    public synchronized boolean isManagingDive() {
        return "running".equals(state) && managedDive.isManaging();
    }

    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("water_safety_patch_takeovers", waterPatchFailures.count(activePatchId));
        result.addProperty("water_safety_rejected_patches", waterPatchFailures.rejectedCount());
        result.addProperty("surface_column_attempts", surfaceColumnAttempts);
        result.addProperty("surface_column_fallbacks", surfaceColumnFallbacks);
        result.add("resource_digdown", resourceDigDown.status());
        result.addProperty("schema", "native_task_status_v1");
        result.addProperty("local_harvest_only",localHarvestOnly);
        if (!woodSearchRequest.isBlank()) result.addProperty("request_id", woodSearchRequest);
        if (portalDirtAnchor != null) {
            JsonObject anchor = new JsonObject();
            anchor.addProperty("x", portalDirtAnchor.getX());
            anchor.addProperty("y", portalDirtAnchor.getY());
            anchor.addProperty("z", portalDirtAnchor.getZ());
            result.add("portal_dirt_anchor", anchor);
            result.addProperty("portal_dirt_radius", 4);
            result.addProperty("portal_dirt_stock_target", requested);
            result.addProperty("portal_dirt_rejected_candidates", rejectedPortalDirt.size());
        }
        result.addProperty("task", approachOnly == null ? "collect_blocks" : approachOnly.command());
        if (approachOnly != null) {
            result.addProperty("approach_only", true);
            result.add("resource_target", coordinate(approachOnly.block()));
            result.addProperty("target_block", approachOnly.blockName());
            result.addProperty("function_log", approachFunctionLog);
        }
        result.addProperty("state", state);
        result.addProperty("phase", phase);
        result.addProperty("reason", reason);
        result.addProperty("block", requestedBlock);
        result.addProperty("requested", requested);
        result.addProperty("collected", collected);
        result.addProperty("inventory_before", inventoryBefore);
        result.addProperty("inventory_observed", inventoryObserved);
        if (!repeatUntilItem.isBlank()) {
            result.addProperty("repeat_until", repeatUntilItem);
            result.addProperty("repeat_until_count", repeatUntilCount);
            result.addProperty("max_attempts", repeatMaxAttempts);
            result.addProperty("attempts", repeatAttempts);
            result.addProperty("observed", repeatObserved);
        }
        result.addProperty("route_rejected", routeRejected);
        result.addProperty("search_passes", searchPasses);
        result.addProperty("candidate_index", searchCandidateIndex);
        result.addProperty("candidate_count", searchCandidates.size());
        result.addProperty("mining_patch_page", gravelPatchPage + 1);
        result.addProperty("mining_patches_per_page", com.wavy.andynative.search.MiningPatchPage.SIZE);
        result.addProperty("attempted_patches_on_page", attemptedPatchIds.size());
        result.addProperty("evaluated_ore_patches_on_page", evaluatedOrePatchIds.size());
        result.addProperty("ore_approach_options_on_page", oreApproachOptions.size());
        if (!activePatchId.isBlank()) result.addProperty("active_patch", activePatchId);
        result.addProperty("reactive_excavation_steps", excavationStepCount);
        result.addProperty("reactive_excavation_used", reactiveExcavationUsed);
        if (isOreRequest() && target != null) {
            result.addProperty("ore_approach_break_budget", approachBreakBudget);
            result.addProperty("ore_approach_breaks_used", approachBreaksUsed);
        }
        result.addProperty("service_return_fallback", serviceReturnFallback);
        if (excavationServiceAnchor != null) {
            result.add("excavation_service_anchor", coordinate(excavationServiceAnchor));
        }
        if (excavationStaging != null) result.add("excavation_staging", coordinate(excavationStaging));
        if (excavationStepFeet != null) result.add("excavation_step", coordinate(excavationStepFeet));
        if (queuedExcavationFeet != null) result.add("queued_excavation_step", coordinate(queuedExcavationFeet));
        if (miningApproach != null) {
            result.addProperty("mining_approach_cost", miningApproach.route().cost());
            result.addProperty("mining_approach_submerged", miningApproach.submerged());
            result.addProperty("mining_approach_swimming", miningApproach.swimming());
            result.add("mining_approach_feet", coordinate(miningApproach.feet()));
        }
        result.addProperty("managed_dive", managedDive.isManaging());
        result.addProperty("retreat_air_threshold", managedDive.retreatAirThreshold());
        if (managedDive.breathingAnchor() != null) {
            result.add("breathing_anchor", coordinate(managedDive.breathingAnchor()));
        }
        if (isGravelRequest()) {
            result.addProperty("patch_page", gravelPatchPage + 1);
            result.addProperty("patches_per_page", GravelCollectionPolicy.PATCHES_PER_PAGE);
            if (selectedGravelApproach != null) {
                result.addProperty(
                    "gravel_stance",
                    selectedGravelApproach.submerged() ? "submerged_swim" : "non_submerged"
                );
            }
            if (gravelDoorStation != null) result.add("door_station", coordinate(gravelDoorStation));
            result.addProperty("door_ready", gravelDoorReady);
            if (!gravelDoorItem.isBlank()) result.addProperty("door_item", gravelDoorItem);
            if (!activePatchId.isBlank()) {
                List<Integer> yields = gravelSessionYields.getOrDefault(activePatchId, List.of());
                JsonArray sessions = new JsonArray();
                yields.forEach(sessions::add);
                result.add("gravel_dive_session_yields", sessions);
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
        result.addProperty("local_patch_route_checks", localPatchRouteChecks);
        result.addProperty("local_patch_route_node_limit", 384);
        result.addProperty("selection_strategy", localWorksiteStoneMode
            ? "concept_grounded_local_worksite"
            : selectionStrategy);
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

    private static int remainingToolDurability(MinecraftClient client, BlockSearch.Family family) {
        int best = 0;
        for (int slot = 0; slot < client.player.getInventory().size(); slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty() || !stack.isDamageable()) continue;
            String item = Registries.ITEM.getId(stack.getItem()).getPath();
            if (!toolMatchesFamily(item, family)) continue;
            best = Math.max(best, stack.getMaxDamage() - stack.getDamage());
        }
        return best;
    }

    static boolean toolMatchesFamily(String item, BlockSearch.Family family) {
        return switch (family) {
            case ORE, STONE -> item.endsWith("_pickaxe");
            case LOG -> item.endsWith("_axe") && !item.endsWith("_pickaxe");
            case GRAVEL -> item.endsWith("_shovel");
            case BLOCK -> item.endsWith("_pickaxe")
                || item.endsWith("_shovel")
                || (item.endsWith("_axe") && !item.endsWith("_pickaxe"));
            case WATER, LAVA -> false;
        };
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
        if (waterRejectedBlocks.contains(position)) return false;
        if (approachOnly != null && !position.equals(approachOnly.block())) return false;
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
