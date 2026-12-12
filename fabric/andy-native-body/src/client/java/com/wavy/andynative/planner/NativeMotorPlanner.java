package com.wavy.andynative.planner;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.control.NativeLookController;
import com.wavy.andynative.motor.SlowBridgeSkillFollower;
import com.wavy.andynative.motor.SprintJumpSkillFollower;
import com.wavy.andynative.motor.TowerBlockSkillFollower;
import com.wavy.andynative.motor.TowerTimingMemory;
import com.wavy.andynative.record.PathPlanLogger;
import com.wavy.andynative.record.RouteFunctionLogger;
import com.wavy.andynative.task.NativeTargeting;
import com.wavy.andynative.task.NativeDigDownTask;
import com.wavy.andynative.task.TargetAcquisitionController;
import java.time.Duration;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;
import net.minecraft.util.math.Box;

/**
 * Player-input-only voxel navigator. Classical A* produces walk, jump-step,
 * bounded drop, conservative dig, swim, and inventory-bounded scaffold
 * transitions; execution remains ordinary camera, key, attack/use, and hotbar
 * input through MotorIntentBus.
 */
public final class NativeMotorPlanner implements PlannerPort {
    @Override public synchronized void pauseForSafety(long elapsedNanos) {
        if (lastProgressNanos > 0) lastProgressNanos += elapsedNanos;
        if (digStartedNanos > 0) digStartedNanos += elapsedNanos;
        if (lastPlacementUseNanos > 0) lastPlacementUseNanos += elapsedNanos;
        if (placeUpLandingStartedNanos > 0) placeUpLandingStartedNanos += elapsedNanos;
        if (goal != null && !"failed".equals(state) && !"cancelled".equals(state) && !"succeeded".equals(state)) {
            if (functionDuty != null) functionDuty.restart(functionWorldTick, "safety_pause", "water_safety");
            queries.clear();
            if (!route.isEmpty()) clearRouteDisplay("paused_for_water_safety");
            route = List.of();
            waypointIndex = 0;
            clearPlaceUpLanding();
            cancelMotorSkills();
            state = "planning";
            detail = "paused_for_water_safety";
        }
    }
    private static final double WAYPOINT_RADIUS = 0.24;
    private static final double FORWARD_ENTER_YAW_DEGREES = 8.0;
    private static final double FORWARD_EXIT_YAW_DEGREES = 18.0;
    private static final int MAX_STRAIGHT_LOOKAHEAD_NODES = 4;
    private static final double SETTLED_HORIZONTAL_SPEED = 0.025;
    private static final int SETTLED_TICKS_REQUIRED = 3;
    private static final long PLACE_PULSE_INTERVAL_NANOS = Duration.ofMillis(300).toNanos();
    private static final long STUCK_TIMEOUT_NANOS = Duration.ofSeconds(4).toNanos();
    private static final long SWIM_COLLISION_REPLAN_NANOS = Duration.ofMillis(750).toNanos();
    private static final int MAX_REPLANS = 4;
    private static final Set<String> PROTECTED_BLOCKS = Set.of(
        "bedrock", "barrier", "chest", "trapped_chest", "barrel",
        "crafting_table", "furnace", "blast_furnace", "smoker", "anvil",
        "enchanting_table", "brewing_stand", "respawn_anchor", "nether_portal",
        "end_portal", "end_portal_frame"
    );
    private static final Set<String> HAZARDS = Set.of(
        "fire", "soul_fire", "cactus", "sweet_berry_bush", "powder_snow",
        "magma_block", "campfire", "soul_campfire"
    );
    private final NativeInventoryAutomation inventoryAutomation;
    private final ScaffoldMaterialService scaffoldMaterials;
    private final TowerBlockSkillFollower towerSkill;
    private final RouteEquipment routeEquipment;
    private ConstructionRequirements constructionRequirements;
    @Override public void setConstructionRequirements(ConstructionRequirements requirements) {
        constructionRequirements=requirements;
    }
    private com.wavy.andynative.motor.PlannedTowerUp primitiveTower;
    private com.wavy.andynative.motor.AlignFunction.Execution towerAlignment;
    private boolean primitiveTowerFallback;
    private final SlowBridgeSkillFollower slowBridgeSkill = new SlowBridgeSkillFollower();
    private final SprintJumpSkillFollower sprintJumpSkill = new SprintJumpSkillFollower();
    private final NativeDigDownTask routeDigDown = new NativeDigDownTask();
    private BlockPos routeDigDownFloor;
    private boolean routeDigDownBreakObserved;
    private final PathPlanLogger pathPlanLogger;
    private final RouteFunctionLogger functionLogger;
    private RouteFunctionLogger.Duty functionDuty;
    private long functionWorldTick = -1;
    private Vec3d goal;
    private List<VoxelRoutePlanner.RouteStep> route = List.of();
    private java.util.function.Consumer<JsonObject> routeDisplay;
    private boolean anyAngleWalking;
    private RouteFunctionLogger.Duty resourceFunctionDuty;
    private java.util.function.Consumer<JsonObject> resourceRouteDisplay;
    private Set<BlockPos> resourceProtectedBlocks = Set.of();
    private int waypointIndex;
    private String state = "idle";
    private String detail = "";
    private String routeMove = "";
    private double remaining;
    private MotorSource motorSource = MotorSource.AUTONOMOUS;
    private double arrivalRadius = 0.65;
    private int settledTicks;
    private int expanded;
    private int plannedBreaks;
    private int completedBreaks;
    private int plannedPlacements;
    private int completedPlacements;
    private int replans;
    private long planningMillis;
    private double routeCost = Double.POSITIVE_INFINITY;
    private long lastProgressNanos;
    private double bestWaypointDistance = Double.POSITIVE_INFINITY;
    private BlockPos diggingBlock;
    private final TargetAcquisitionController digAcquisition = new TargetAcquisitionController();
    private Vec3d digAim;
    private long digStartedNanos;
    private BlockPos placingBlock;
    private String placingItem = "";
    private long lastPlacementUseNanos;
    private BlockPos placeUpLandingSupport;
    private long placeUpLandingStartedNanos;
    private boolean forwardEngaged;
    private boolean allowRouteDigging = true;
    private boolean allowSprintJumpTransition = true;
    private boolean allowWaterThrust = true;
    private boolean allowRoutePlacement = true;
    private boolean primitiveRouteCosts;
    private boolean diffuserRoute;
    private com.wavy.andynative.motor.RunMotor diffuserRun;
    private boolean diffuserJumpStarted;
    private VoxelRoutePlanner.JumpLaunch diffuserJumpLaunch;
    private boolean diffuserJumpAirborne;
    private com.wavy.andynative.motor.AlignFunction.Execution diffuserShaftAlignment;
    private DestinationFilter.Mode routeDestinationFilter = DestinationFilter.Mode.APPLY;
    private Set<BlockPos> preservedRouteBlocks = Set.of();
    private int routeMaxExpanded = VoxelRoutePlanner.DEFAULT_MAX_EXPANDED;
    private int routeHorizontalRadius = VoxelRoutePlanner.DEFAULT_HORIZONTAL_RADIUS;
    private int routeVerticalRadius = VoxelRoutePlanner.DEFAULT_VERTICAL_RADIUS;
    private QuantizedStanceGoal quantizedStanceGoal;
    private PlannerPort.TacticalStepGoal tacticalStepGoal;
    private final MovementDisturbanceCompensator disturbanceCompensator =
        new MovementDisturbanceCompensator();
    private boolean raycastPerceptionEnabled = true;
    private long raycastPerceptionSamples;
    private JsonObject latestRaycastPerception;
    private final java.util.LinkedHashMap<QueryKey, PendingQuery> queries = new java.util.LinkedHashMap<>();
    private String lastPlanningReason = "";
    private boolean planningPending;
    private boolean localTraversal;

    public synchronized void localTraversal(boolean enabled) {
        if (localTraversal == enabled) return;
        localTraversal = enabled;
        queries.clear();
        planningPending = false;
    }
    private boolean routePartial;
    private final TransitionFailureMemory transitionFailures = new TransitionFailureMemory();
    private record QueryKey(Object world, BlockPos start, List<BlockPos> goals, boolean digging,
        boolean placement, boolean sprintJump, Set<BlockPos> preserved, String interaction,
        int expandedLimit, int horizontalRadius, int verticalRadius, int inventoryHash,
        String routeCostProfile, DestinationFilter.Mode destinationFilter) {}
    private record PendingQuery(VoxelRoutePlanner.SearchSession search, long started) {}

    @Override public synchronized boolean planningPending() { return planningPending; }
    @Override public synchronized String lastPlanningReason() { return lastPlanningReason; }

    private VoxelRoutePlanner.Result advanceQuery(MinecraftClient client, MinecraftTerrain terrain,
        BlockPos start, List<BlockPos> goals, int limit, int horizontalRadius, int verticalRadius,
        VoxelRoutePlanner.InteractionGoal interaction) {
        return advanceQuery(client, terrain, start, goals, limit, horizontalRadius,
            verticalRadius, interaction, DestinationFilter.Mode.APPLY);
    }

    private VoxelRoutePlanner.Result advanceQuery(MinecraftClient client, MinecraftTerrain terrain,
        BlockPos start, List<BlockPos> goals, int limit, int horizontalRadius, int verticalRadius,
        VoxelRoutePlanner.InteractionGoal interaction, DestinationFilter.Mode destinationFilter) {
        int inventoryHash = 1;
        for (int i = 0; i < 36; i++) {
            ItemStack stack = client.player.getInventory().getStack(i);
            inventoryHash = 31 * inventoryHash + java.util.Objects.hash(stack.getItem(), stack.getCount(), stack.getDamage());
        }
        QueryKey key = new QueryKey(client.world, start, List.copyOf(goals), terrain.allowDigging,
            terrain.placementBlocks > 0, terrain.allowSprintJump, terrain.preservedBlocks,
            interaction == null ? "travel" : interaction.getClass().getName(), limit, horizontalRadius, verticalRadius, inventoryHash,
            terrain.routeCostProfile(), destinationFilter);
        long now = System.nanoTime();
        PendingQuery query = queries.get(key);
        if (query == null || now - query.started() > Duration.ofSeconds(30).toNanos()) {
            if (queries.size() >= 128) queries.remove(queries.keySet().iterator().next());
            var session = localTraversal
                ? LocalTraversalPlanner.start(new com.wavy.andynative.conceptpath.MinecraftConceptWorld(client),
                    start, goals, interaction, destinationFilter)
                : VoxelRoutePlanner.startSearch(terrain, start, goals, limit, horizontalRadius,
                    verticalRadius, interaction, destinationFilter);
            query = new PendingQuery(session, now);
            queries.put(key, query);
        }
        var result = now - query.started() > Duration.ofSeconds(5).toNanos()
            ? query.search().stopAtBudget()
            : localTraversal ? LocalTraversalPlanner.advance(query.search())
                : query.search().advance(512, PlanningBudget.deadline());
        planningPending = result.status() == VoxelRoutePlanner.Status.SEARCHING;
        lastPlanningReason = result.status().name() + ":" + result.reason();
        return result;
    }

    public NativeMotorPlanner() {
        this(null, null, new ScaffoldMaterialService(), new NativeInventoryAutomation("route_planner"));
    }

    public NativeMotorPlanner(Path motorSkillMemoryPath) {
        this(motorSkillMemoryPath, null,
            new ScaffoldMaterialService(), new NativeInventoryAutomation("route_planner"));
    }

    public NativeMotorPlanner(Path motorSkillMemoryPath, PathPlanLogger pathPlanLogger) {
        this(motorSkillMemoryPath, pathPlanLogger,
            new ScaffoldMaterialService(), new NativeInventoryAutomation("route_planner"));
    }

    public NativeMotorPlanner(
        Path motorSkillMemoryPath,
        PathPlanLogger pathPlanLogger,
        ScaffoldMaterialService scaffoldMaterials,
        NativeInventoryAutomation inventoryAutomation
    ) {
        this(motorSkillMemoryPath, pathPlanLogger, scaffoldMaterials, inventoryAutomation, null);
    }

    public NativeMotorPlanner(
        Path motorSkillMemoryPath,
        PathPlanLogger pathPlanLogger,
        ScaffoldMaterialService scaffoldMaterials,
        NativeInventoryAutomation inventoryAutomation,
        RouteFunctionLogger functionLogger
    ) {
        towerSkill = new TowerBlockSkillFollower(new TowerTimingMemory(motorSkillMemoryPath));
        this.pathPlanLogger = pathPlanLogger;
        this.functionLogger = functionLogger;
        this.scaffoldMaterials = java.util.Objects.requireNonNull(scaffoldMaterials);
        this.inventoryAutomation = java.util.Objects.requireNonNull(inventoryAutomation);
        routeEquipment = new RouteEquipment(scaffoldMaterials, inventoryAutomation);
    }

    @Override
    public synchronized void goTo(Vec3d nextGoal, MotorSource source, double requestedArrivalRadius) {
        quantizedStanceGoal = null;
        allowSprintJumpTransition = true;
        beginRoute(nextGoal, source, requestedArrivalRadius, true, Set.of());
    }

    @Override
    public synchronized void getTo(Vec3d nextGoal) {
        startGetTo(nextGoal, "getto");
    }

    @Override
    public synchronized void getToWithNodes(Vec3d nextGoal, java.util.function.Consumer<JsonObject> observer) {
        startGetTo(nextGoal, "gettownodeslegacy");
        routeDisplay = java.util.Objects.requireNonNull(observer);
        clearRouteDisplay("planning");
    }

    private void startGetTo(Vec3d nextGoal, String dutyName) {
        quantizedStanceGoal = null;
        allowSprintJumpTransition = true;
        beginRoute(nextGoal, MotorSource.AUTONOMOUS, 0.65, true, Set.of(),
            VoxelRoutePlanner.DEFAULT_MAX_EXPANDED,
            VoxelRoutePlanner.DEFAULT_HORIZONTAL_RADIUS,
            VoxelRoutePlanner.DEFAULT_VERTICAL_RADIUS, true, false, dutyName, DestinationFilter.Mode.SKIP);
        anyAngleWalking = true;
    }

    private void publishRouteDisplay(JsonObject graph) {
        var observer = resourceRouteDisplay == null ? routeDisplay : resourceRouteDisplay;
        if (observer == null) return;
        try { observer.accept(graph); }
        catch (RuntimeException error) {
            // A display failure must never change the selected route or motor execution.
            org.slf4j.LoggerFactory.getLogger(NativeMotorPlanner.class).warn("Route display unavailable", error);
        }
    }

    private void clearRouteDisplay(String reason) {
        publishRouteDisplay(RouteVisualization.clear(reason));
    }

    @Override public synchronized String beginResourceApproachDuty(String name, BlockPos target,
        java.util.function.Consumer<JsonObject> observer) {
        endResourceApproachDuty("superseded", "new_resource_approach");
        resourceProtectedBlocks = Set.of(target.toImmutable());
        anyAngleWalking = false;
        routeDisplay = null;
        resourceRouteDisplay = observer;
        resourceFunctionDuty = functionLogger == null ? null : functionLogger.begin(name,
            Vec3d.ofCenter(target), MotorSource.AUTONOMOUS, DestinationFilter.Mode.APPLY);
        clearRouteDisplay("resource_approach_started");
        return resourceFunctionDuty == null ? "" : resourceFunctionDuty.path().toString();
    }

    @Override public synchronized void endResourceApproachDuty(String outcome, String reason) {
        if (!"succeeded".equals(outcome)) clearRouteDisplay(reason);
        if (resourceFunctionDuty != null) resourceFunctionDuty.finish(functionWorldTick, outcome, reason);
        resourceFunctionDuty = null;
        resourceRouteDisplay = null;
        resourceProtectedBlocks = Set.of();
    }

    @Override public synchronized void observeResourceApproachRoute(VoxelRoutePlanner.Result result) {
        if (resourceRouteDisplay != null && result.found()) publishRouteDisplay(RouteVisualization.found(result, result.steps().size()));
    }

    @Override public synchronized void protectResourceApproachPatch(Set<BlockPos> blocks) {
        if (resourceProtectedBlocks.isEmpty()) return;
        var protectedBlocks = new java.util.HashSet<>(resourceProtectedBlocks);
        protectedBlocks.addAll(blocks);
        resourceProtectedBlocks = Set.copyOf(protectedBlocks);
    }

    @Override
    public synchronized MacroPlan previewMacro(MinecraftClient client, BlockPos target) {
        if (client.player == null || client.world == null) {
            return new MacroPlan(List.of(), target, target, "player is not in a world", 0, 0);
        }
        // Reuse observed collision/support, mining permissions and tool policy.
        // Macro RUN edges may reuse bounded local A*. This preview never changes
        // the main resumable query, begins an execution duty, or calls a motor.
        MinecraftTerrain terrain = new MinecraftTerrain(client, true, false, false, Set.of(), false);
        return MacroPlanner.plan(new MacroNodeGenerator.World() {
            public boolean known(BlockPos p) {
                return !client.world.isOutOfHeightLimit(p) && client.world.isChunkLoaded(p);
            }
            public boolean passable(BlockPos p) { return terrain.isPassable(p); }
            public boolean support(BlockPos p) { return terrain.hasSupport(p); }
            public boolean walkingSupport(BlockPos p) { return fullWalkingSupport(client, p); }
            public boolean breakable(BlockPos p) { return Double.isFinite(terrain.breakCost(p)); }
            public String material(BlockPos p) { return blockId(client.world.getBlockState(p)); }
            public int maxDropDistance() { return terrain.maxDropDistance(); }
            public BlockPos surface(int x, int z) {
                BlockPos probe = new BlockPos(x, client.player.getBlockY(), z);
                if (!known(probe)) return null;
                BlockPos feet = new BlockPos(x, client.world.getTopY(
                    net.minecraft.world.Heightmap.Type.MOTION_BLOCKING_NO_LEAVES, x, z), z);
                return known(feet) && known(feet.up()) && known(feet.down())
                    && terrain.isPassable(feet) && terrain.isPassable(feet.up())
                    && terrain.hasSupport(feet.down()) ? feet : null;
            }
        }, playerFeet(client), target);
    }

    @Override
    public synchronized void goToWithoutSprintJump(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius
    ) {
        quantizedStanceGoal = null;
        allowSprintJumpTransition = false;
        beginRoute(nextGoal, source, requestedArrivalRadius, true, Set.of());
    }

    @Override
    public synchronized void goToStance(QuantizedStanceGoal nextGoal, MotorSource source) {
        goToStancePreserving(nextGoal, source, Set.of());
    }

    @Override
    public synchronized void goToStancePreserving(QuantizedStanceGoal nextGoal, MotorSource source,
        Set<BlockPos> preserved) {
        quantizedStanceGoal = nextGoal;
        allowSprintJumpTransition = !nextGoal.forbidSprintJump();
        beginRoute(nextGoal.navigationPoint(), source, nextGoal.arrivalRadius(), true, preserved);
    }

    @Override
    public synchronized void goToStanceWithoutDigging(QuantizedStanceGoal nextGoal, MotorSource source) {
        quantizedStanceGoal = nextGoal;
        allowSprintJumpTransition = !nextGoal.forbidSprintJump();
        beginRoute(nextGoal.navigationPoint(), source, nextGoal.arrivalRadius(), false, Set.of());
    }

    @Override
    public synchronized void goToStanceWithoutEdits(QuantizedStanceGoal nextGoal, MotorSource source) {
        quantizedStanceGoal = nextGoal;
        allowSprintJumpTransition = !nextGoal.forbidSprintJump();
        beginRoute(nextGoal.navigationPoint(), source, nextGoal.arrivalRadius(), false, Set.of(),
            1_536, 12, 8, false);
    }

    @Override
    public synchronized void goToPreserving(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius,
        Set<BlockPos> preservedBlocks
    ) {
        quantizedStanceGoal = null;
        allowSprintJumpTransition = true;
        beginRoute(nextGoal, source, requestedArrivalRadius, true, preservedBlocks);
    }

    @Override
    public synchronized void goToTacticalStepPreserving(
        Vec3d nextGoal,
        MotorSource source,
        Set<BlockPos> preservedBlocks
    ) {
        goToTacticalStepPreserving(
            new PlannerPort.TacticalStepGoal(BlockPos.ofFloored(nextGoal), List.of()),
            source,
            preservedBlocks
        );
    }

    @Override
    public synchronized void goToTacticalStepPreserving(
        PlannerPort.TacticalStepGoal nextGoal,
        MotorSource source,
        Set<BlockPos> preservedBlocks
    ) {
        quantizedStanceGoal = null;
        allowSprintJumpTransition = false;
        beginRoute(Vec3d.ofBottomCenter(nextGoal.feet()), source, 0.18, true,
            preservedBlocks, 768, 4, 4, true, false, "tactical_step");
        tacticalStepGoal = nextGoal;
        allowWaterThrust = nextGoal.allowWaterThrust();
    }

    @Override
    public synchronized void goToTacticalStepPreservingWithoutPlacement(
        Vec3d nextGoal,
        MotorSource source,
        Set<BlockPos> preservedBlocks
    ) {
        quantizedStanceGoal = null;
        allowSprintJumpTransition = false;
        beginRoute(nextGoal, source, 0.18, true, preservedBlocks, 768, 4, 4, false, false, "tactical_step");
    }

    @Override
    public synchronized void goToLocalStancePreserving(
        QuantizedStanceGoal nextGoal,
        MotorSource source,
        Set<BlockPos> preservedBlocks
    ) {
        quantizedStanceGoal = nextGoal;
        allowSprintJumpTransition = !nextGoal.forbidSprintJump();
        beginRoute(nextGoal.navigationPoint(), source, nextGoal.arrivalRadius(), true,
            preservedBlocks, 1_536, 8, 8, true);
    }

    @Override
    public synchronized void goToWithoutDigging(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius
    ) {
        quantizedStanceGoal = null;
        allowSprintJumpTransition = true;
        beginRoute(nextGoal, source, requestedArrivalRadius, false, Set.of());
    }

    @Override
    public synchronized void goToGroundOnly(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius
    ) {
        quantizedStanceGoal = null;
        allowSprintJumpTransition = true;
        beginRoute(nextGoal, source, requestedArrivalRadius, false, Set.of(),
            VoxelRoutePlanner.DEFAULT_MAX_EXPANDED,
            VoxelRoutePlanner.DEFAULT_HORIZONTAL_RADIUS,
            VoxelRoutePlanner.DEFAULT_VERTICAL_RADIUS,
            false);
    }

    private void beginRoute(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius,
        boolean allowDigging,
        Set<BlockPos> preservedBlocks
    ) {
        beginRoute(nextGoal, source, requestedArrivalRadius, allowDigging, preservedBlocks,
            VoxelRoutePlanner.DEFAULT_MAX_EXPANDED,
            VoxelRoutePlanner.DEFAULT_HORIZONTAL_RADIUS,
            VoxelRoutePlanner.DEFAULT_VERTICAL_RADIUS,
            true);
    }

    private void beginRoute(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius,
        boolean allowDigging,
        Set<BlockPos> preservedBlocks,
        int maxExpanded,
        int horizontalRadius,
        int verticalRadius,
        boolean allowPlacement
    ) {
        beginRoute(nextGoal, source, requestedArrivalRadius, allowDigging, preservedBlocks,
            maxExpanded, horizontalRadius, verticalRadius, allowPlacement, false);
    }

    private void beginRoute(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius,
        boolean allowDigging,
        Set<BlockPos> preservedBlocks,
        int maxExpanded,
        int horizontalRadius,
        int verticalRadius,
        boolean allowPlacement,
        boolean usePrimitiveRouteCosts
    ) {
        String dutyName = quantizedStanceGoal != null ? "go_to_stance"
            : !allowDigging && !allowPlacement ? "ground_travel" : "go_to";
        beginRoute(nextGoal, source, requestedArrivalRadius, allowDigging, preservedBlocks,
            maxExpanded, horizontalRadius, verticalRadius, allowPlacement, usePrimitiveRouteCosts, dutyName);
    }

    private void beginRoute(Vec3d nextGoal, MotorSource source, double requestedArrivalRadius,
        boolean allowDigging, Set<BlockPos> preservedBlocks, int maxExpanded,
        int horizontalRadius, int verticalRadius, boolean allowPlacement,
        boolean usePrimitiveRouteCosts, String dutyName) {
        beginRoute(nextGoal, source, requestedArrivalRadius, allowDigging, preservedBlocks,
            maxExpanded, horizontalRadius, verticalRadius, allowPlacement, usePrimitiveRouteCosts,
            dutyName, DestinationFilter.Mode.APPLY);
    }

    private void beginRoute(Vec3d nextGoal, MotorSource source, double requestedArrivalRadius,
        boolean allowDigging, Set<BlockPos> preservedBlocks, int maxExpanded,
        int horizontalRadius, int verticalRadius, boolean allowPlacement,
        boolean usePrimitiveRouteCosts, String dutyName, DestinationFilter.Mode destinationFilter) {
        clearRouteDisplay("superseded");
        routeDisplay = null;
        anyAngleWalking = false;
        finishFunctionDuty("superseded", "new_navigation_request");
        functionWorldTick = -1;
        routeDestinationFilter = destinationFilter;
        if (resourceFunctionDuty != null) {
            functionDuty = resourceFunctionDuty;
            functionDuty.restart(functionWorldTick, "resource_route_stage", dutyName);
        } else functionDuty = functionLogger == null ? null
            : functionLogger.begin(dutyName, nextGoal, source, destinationFilter);
        goal = nextGoal;
        routePartial = false;
        queries.clear();
        transitionFailures.clear();
        motorSource = source;
        allowRouteDigging = allowDigging;
        allowWaterThrust = true;
        allowRoutePlacement = allowPlacement;
        primitiveRouteCosts = usePrimitiveRouteCosts;
        diffuserRoute = false;
        tacticalStepGoal = null;
        disturbanceCompensator.reset();
        preservedRouteBlocks = immutablePositions(preservedBlocks);
        routeMaxExpanded = maxExpanded;
        routeHorizontalRadius = horizontalRadius;
        routeVerticalRadius = verticalRadius;
        arrivalRadius = MathHelper.clamp(requestedArrivalRadius, 0.05, 2.0);
        route = List.of();
        routeCost = Double.POSITIVE_INFINITY;
        waypointIndex = 0;
        settledTicks = 0;
        expanded = 0;
        plannedBreaks = 0;
        completedBreaks = 0;
        plannedPlacements = 0;
        completedPlacements = 0;
        replans = 0;
        planningMillis = 0L;
        routeMove = "";
        diggingBlock = null;
        placingBlock = null;
        placingItem = "";
        lastPlacementUseNanos = 0L;
        clearPlaceUpLanding();
        cancelMotorSkills();
        forwardEngaged = false;
        inventoryAutomation.reset();
        state = "planning";
        detail = "route_requested";
    }

    @Override
    public synchronized void cancel(String reason) {
        // Internal resource stages cancel settled routes before ray acquisition.
        // Keep their last graph until the next stage or the outer duty's outcome.
        if (resourceProtectedBlocks.isEmpty()) clearRouteDisplay("cancelled");
        routeDisplay = null;
        finishFunctionDuty("cancelled", reason);
        queries.clear();
        planningPending = false;
        goal = null;
        quantizedStanceGoal = null;
        tacticalStepGoal = null;
        primitiveRouteCosts = false;
        disturbanceCompensator.reset();
        route = List.of();
        routeCost = Double.POSITIVE_INFINITY;
        waypointIndex = 0;
        state = "cancelled";
        detail = reason;
        routeMove = "";
        routeCost = Double.POSITIVE_INFINITY;
        diggingBlock = null;
        placingBlock = null;
        placingItem = "";
        lastPlacementUseNanos = 0L;
        clearPlaceUpLanding();
        cancelMotorSkills();
        forwardEngaged = false;
        inventoryAutomation.reset();
    }

    @Override
    public synchronized void setRaycastPerceptionEnabled(boolean enabled) {
        raycastPerceptionEnabled = enabled;
    }

    @Override
    public synchronized void observeRaycast(JsonObject observation) {
        if (!raycastPerceptionEnabled || observation == null) return;
        latestRaycastPerception = observation.deepCopy();
        raycastPerceptionSamples++;
    }

    @Override
    public synchronized void cancel(MinecraftClient client, String reason) {
        inventoryAutomation.closeOpenedScreen(client);
        cancel(reason);
    }

    @Override
    public synchronized void tick(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        if (goal == null || client.player == null || client.world == null) return;
        functionWorldTick = client.world.getTime();
        if (tacticalStepGoal != null && tacticalStepGoalSatisfied(client, tacticalStepGoal)) {
            completeRoute(client, bus, nowNanos, "tactical_cell_and_continuation_ready");
            return;
        }
        if ("planning".equals(state)) {
            plan(client, bus, nowNanos);
            return;
        }
        if ("settling".equals(state)) {
            settle(client, bus, nowNanos);
            return;
        }
        if ("running".equals(state)) {
            navigate(client, bus, nowNanos);
            if (functionDuty != null) functionDuty.completeThrough(functionWorldTick, waypointIndex);
        }
    }

    @Override
    public synchronized RouteProbe probe(MinecraftClient client, Vec3d probeGoal) {
        return probe(client, probeGoal, true);
    }

    @Override
    public synchronized Optional<BlockPos> findReachableGoal(
        MinecraftClient client,
        List<BlockPos> candidateGoals
    ) {
        return findReachableGoal(client, candidateGoals, true, Set.of());
    }

    @Override
    public synchronized Optional<BlockPos> findReachableGoalPreserving(
        MinecraftClient client,
        List<BlockPos> candidateGoals,
        Set<BlockPos> preservedBlocks
    ) {
        return findReachableGoal(client, candidateGoals, true, immutablePositions(preservedBlocks));
    }

    @Override
    public synchronized Optional<BlockPos> findReachableGoalWithoutDigging(
        MinecraftClient client,
        List<BlockPos> candidateGoals
    ) {
        return findReachableGoal(client, candidateGoals, false, Set.of());
    }

    @Override
    public synchronized Optional<BlockPos> findReachableGroundGoal(
        MinecraftClient client,
        List<BlockPos> candidateGoals
    ) {
        return findReachableGoal(client, candidateGoals, false, Set.of(), false);
    }

    @Override
    public synchronized Optional<MiningApproach> planMiningApproach(MinecraftClient client, List<BlockPos> targets) {
        return planMiningApproach(client, targets, Set.of());
    }

    @Override
    public synchronized Optional<MiningApproach> planMiningApproach(MinecraftClient client, List<BlockPos> targets, Set<BlockPos> protectedBlocks) {
        return planInteractionApproach(client, targets, protectedBlocks, true).map(value -> new MiningApproach(
            value.target(), value.feet(), value.aim(), value.submerged(), value.swimming(), value.route()));
    }

    @Override
    public synchronized Optional<MiningApproach> planLocalMiningApproach(MinecraftClient client,
        List<BlockPos> targets, Set<BlockPos> protectedBlocks) {
        // Reuse the interaction goal and search; only the continuation budget changes.
        return planInteractionApproach(client, targets, protectedBlocks, true, 384, 6, 6)
            .map(value -> new MiningApproach(value.target(), value.feet(), value.aim(),
                value.submerged(), value.swimming(), value.route()));
    }

    @Override
    public synchronized Optional<BlockApproach> planBlockApproach(MinecraftClient client, List<BlockPos> targets) {
        return planInteractionApproach(client, targets, Set.of(), false);
    }

    private Optional<BlockApproach> planInteractionApproach(MinecraftClient client, List<BlockPos> targets,
        Set<BlockPos> protectedBlocks, boolean mining) {
        return planInteractionApproach(client, targets, protectedBlocks, mining, 1536, 16, 16);
    }

    private Optional<BlockApproach> planInteractionApproach(MinecraftClient client, List<BlockPos> targets,
        Set<BlockPos> protectedBlocks, boolean mining, int nodeLimit, int horizontalRadius, int verticalRadius) {
        if (client.player == null || client.world == null || targets.isEmpty()) return Optional.empty();
        var allProtected = new java.util.HashSet<>(protectedBlocks);
        allProtected.addAll(targets);
        Set<BlockPos> preserved = immutablePositions(allProtected);
        targets = targets.stream().distinct().sorted(java.util.Comparator.comparingDouble(
            target -> client.player.squaredDistanceTo(Vec3d.ofCenter(target)))).limit(16).toList();
        // Search observed movement geometry only. Terrain modification belongs
        // to the bounded tactical controller, never an unbounded edit history.
        MinecraftTerrain terrain = new MinecraftTerrain(client, false, true, true, preserved, false);
        BlockInteractionGoal interaction = mining
            ? new MiningInteractionGoal(client, targets, new MinecraftTerrain(client, true, true, true, Set.of(), false))
            : new BlockInteractionGoal(client, targets);
        BlockPos start = playerFeet(client);
        VoxelRoutePlanner.Result result = advanceQuery(client, terrain, start, targets,
            nodeLimit, horizontalRadius, verticalRadius, interaction);
        if (result.status() == VoxelRoutePlanner.Status.SEARCHING) return Optional.empty();
        recordPathPlanAttempt(client, (nodeLimit == 384 ? "active_patch_local_" : mining ? "mining_region_" : "block_approach_") + targets.size(), start,
            result.found() ? result.steps().getLast().feet() : targets.getFirst(), true, preserved, terrain, result, false);
        if (!result.found()) return Optional.empty();
        Set<BlockPos> removed = new java.util.HashSet<>();
        Set<BlockPos> placed = new java.util.HashSet<>();
        for (var step : result.steps()) {
            removed.addAll(step.blocksToBreak());
            placed.removeAll(step.blocksToBreak());
            placed.addAll(step.blocksToPlace());
            removed.removeAll(step.blocksToPlace());
        }
        var edits = new VoxelRoutePlanner.Edits(removed, placed);
        BlockPos feet = result.steps().getLast().feet();
        var match = interaction.match(feet, VoxelRoutePlanner.projected(terrain, edits), edits);
        return match == null ? Optional.empty() : Optional.of(new BlockApproach(
            match.target(), feet, match.aim(), match.submerged(), match.swimming(), result));
    }

    @Override
    public synchronized Optional<PatchAccess> planPatchAccess(MinecraftClient client,
        List<BlockPos> entries, Set<BlockPos> protectedTargets) {
        if (client.player == null || client.world == null || entries.isEmpty()) return Optional.empty();
        List<BlockPos> goals = entries.stream().filter(java.util.Objects::nonNull)
            .map(BlockPos::toImmutable).distinct().limit(25).toList();
        if (goals.isEmpty()) return Optional.empty();
        Set<BlockPos> preserved = immutablePositions(protectedTargets);
        BlockPos start = playerFeet(client);

        // The estimator bounds one shared-frontier search; it does not declare
        // the first geometrically attractive marker reachable. Actual A* cost
        // chooses among every shortlisted marker.
        List<PrimitivePathPlanner.Endpoint<BlockPos>> endpoints = goals.stream()
            .map(feet -> PrimitivePathPlanner.Endpoint.travel(
                feet.getX() + "," + feet.getY() + "," + feet.getZ(), feet, feet))
            .toList();
        List<BlockPos> primitiveGoals = PrimitivePathPlanner.rankCandidates(
            PrimitivePathPlanner.TaskType.TRAVEL, start, endpoints, 8).stream()
            .map(candidate -> candidate.endpoint().feet())
            .toList();
        MinecraftTerrain primitiveTerrain = new MinecraftTerrain(
            client, true, false, false, preserved, false, true);
        VoxelRoutePlanner.Result primitive = advanceQuery(
            client, primitiveTerrain, start, primitiveGoals, 4_096, 48, 32, null);
        if (primitive.status() == VoxelRoutePlanner.Status.SEARCHING) return Optional.empty();
        recordPathPlanAttempt(client, "primitive_patch_access_" + primitiveGoals.size(), start,
            primitive.found() ? primitive.steps().getLast().feet() : primitiveGoals.getFirst(),
            true, preserved, primitiveTerrain, primitive, false);
        if (primitive.found()) {
            PrimitivePathPlanner.Compilation compiled = PrimitivePathPlanner.compile(primitive.steps());
            if (compiled.supported()) {
                return Optional.of(new PatchAccess(
                    primitive.steps().getLast().feet(), primitive, true));
            }
        }

        // V1 deliberately has no water or sprint-jump muscle memory. Retain
        // the existing planner as a specialist fallback for those topologies.
        MinecraftTerrain terrain = new MinecraftTerrain(client, true, true, true, preserved, false);
        VoxelRoutePlanner.Result result = advanceQuery(client, terrain, start, goals,
            VoxelRoutePlanner.DEFAULT_MAX_EXPANDED,
            VoxelRoutePlanner.DEFAULT_HORIZONTAL_RADIUS,
            VoxelRoutePlanner.DEFAULT_VERTICAL_RADIUS, null);
        if (result.status() == VoxelRoutePlanner.Status.SEARCHING) return Optional.empty();
        recordPathPlanAttempt(client, "patch_access_" + goals.size(), start,
            result.found() ? result.steps().getLast().feet() : goals.getFirst(),
            true, preserved, terrain, result, false);
        return result.found()
            ? Optional.of(new PatchAccess(result.steps().getLast().feet(), result, false))
            : Optional.empty();
    }

    @Override
    public synchronized Optional<PatchAccess> planSurfaceAccess(MinecraftClient client,
        List<BlockPos> entries, Set<BlockPos> protectedTargets) {
        if (client.player == null || client.world == null || entries.isEmpty()) return Optional.empty();
        List<BlockPos> goals = entries.stream().filter(java.util.Objects::nonNull)
            .map(BlockPos::toImmutable).distinct().limit(8).toList();
        if (goals.isEmpty()) return Optional.empty();
        Set<BlockPos> preserved = immutablePositions(protectedTargets);
        BlockPos start = playerFeet(client);
        // This is the RUN macro edge: no digging, swimming, jumping, or
        // speculative placement. Local terrain modification is planned later
        // as one adjacent categorical action at a time.
        MinecraftTerrain terrain = new MinecraftTerrain(
            client, false, false, false, preserved, false, true);
        VoxelRoutePlanner.Result result = advanceQuery(
            client, terrain, start, goals, 2_048, 48, 20, null);
        if (result.status() == VoxelRoutePlanner.Status.SEARCHING) return Optional.empty();
        recordPathPlanAttempt(client, "primitive_surface_run_" + goals.size(), start,
            result.found() ? result.steps().getLast().feet() : goals.getFirst(),
            false, preserved, terrain, result, false);
        if (!result.found()) return Optional.empty();
        PrimitivePathPlanner.Compilation compiled = PrimitivePathPlanner.compile(result.steps());
        return compiled.supported()
            ? Optional.of(new PatchAccess(result.steps().getLast().feet(), result, true))
            : Optional.empty();
    }

    @Override
    public synchronized void followPatchAccess(PatchAccess access, Set<BlockPos> protectedTargets) {
        followPlannedRoute(Vec3d.ofBottomCenter(access.feet()), MotorSource.AUTONOMOUS,
            0.35, true, protectedTargets, false, access.route(), "patch_access_route",
            access.primitiveCostProfile());
    }

    @Override
    public synchronized TunnelEstimate estimateMiningTunnel(MinecraftClient client,
        BlockPos ore, Set<BlockPos> protectedTargets) {
        if (client.player == null || client.world == null || ore == null) {
            return TunnelEstimate.unavailable();
        }
        MinecraftTerrain terrain = new MinecraftTerrain(client, true, true, false,
            immutablePositions(protectedTargets), false);
        BlockPos start = playerFeet(client);
        BlockPos finish = ore.up();
        TunnelEstimate xFirst = estimateTunnelOrder(terrain, start, finish, true);
        TunnelEstimate zFirst = estimateTunnelOrder(terrain, start, finish, false);
        return xFirst.cost() <= zFirst.cost() ? xFirst : zFirst;
    }

    private static TunnelEstimate estimateTunnelOrder(MinecraftTerrain terrain,
        BlockPos start, BlockPos finish, boolean xFirst) {
        BlockPos cursor = start;
        double cost = 0.0;
        int breaks = 0;
        int travel = 0;
        for (int axis = 0; axis < 2; axis++) {
            boolean xAxis = (axis == 0) == xFirst;
            int delta = xAxis ? finish.getX() - cursor.getX() : finish.getZ() - cursor.getZ();
            int direction = Integer.signum(delta);
            for (int step = 0; step < Math.abs(delta); step++) {
                cursor = cursor.add(xAxis ? direction : 0, 0, xAxis ? 0 : direction);
                if (!terrain.hasSupport(cursor.down())) return TunnelEstimate.unavailable();
                cost += 1.0;
                travel++;
                for (BlockPos occupied : List.of(cursor.up(), cursor)) {
                    if (terrain.isPassable(occupied)) continue;
                    double breakCost = terrain.breakCost(occupied);
                    if (!Double.isFinite(breakCost)) return TunnelEstimate.unavailable();
                    cost += breakCost;
                    breaks++;
                }
            }
        }
        // Vertical edits require a staircase or shaft selected by the tactical
        // controller. Charge a conservative three-block step, then enforce a
        // live break budget while executing rather than trusting this forecast.
        int vertical = Math.abs(finish.getY() - start.getY());
        cost += vertical * (1.65 + 3.0 * 6.0);
        breaks += vertical * 3;
        travel += vertical;
        return new TunnelEstimate(cost + travel, breaks, travel);
    }

    @Override
    public synchronized void followBlockApproach(BlockApproach approach, MotorSource source, Set<BlockPos> targets) {
        followPlannedRoute(Vec3d.ofBottomCenter(approach.feet()), source,
            0.18, true, targets, true, approach.route(), "block_approach_route", false);
    }

    @Override
    public synchronized void followMiningApproach(MiningApproach approach, MotorSource source, Set<BlockPos> targets) {
        followPlannedRoute(Vec3d.ofBottomCenter(approach.feet()), source,
            0.18, true, targets, true, approach.route(), "mining_approach_route", false);
    }

    private void followPlannedRoute(Vec3d plannedGoal, MotorSource source,
        double requestedArrivalRadius, boolean allowDigging, Set<BlockPos> preservedBlocks,
        boolean allowPlacement, VoxelRoutePlanner.Result plannedRoute, String routeDetail,
        boolean usePrimitiveRouteCosts) {
        quantizedStanceGoal = null;
        allowSprintJumpTransition = !usePrimitiveRouteCosts;
        beginRoute(plannedGoal, source, requestedArrivalRadius, allowDigging,
            preservedBlocks, VoxelRoutePlanner.DEFAULT_MAX_EXPANDED,
            VoxelRoutePlanner.DEFAULT_HORIZONTAL_RADIUS,
            VoxelRoutePlanner.DEFAULT_VERTICAL_RADIUS, allowPlacement, usePrimitiveRouteCosts,
            routeDetail.replaceFirst("_route$", ""));
        allowWaterThrust = !localTraversal && !usePrimitiveRouteCosts;
        if (localTraversal) return; // Replan supplied routes under the active travel constraints.
        route = plannedRoute.steps();
        if (resourceRouteDisplay != null) publishRouteDisplay(RouteVisualization.found(plannedRoute, route.size()));
        routeCost = plannedRoute.cost();
        expanded = plannedRoute.expanded();
        waypointIndex = Math.min(1, route.size());
        plannedBreaks = route.stream().mapToInt(step -> step.blocksToBreak().size()).sum();
        plannedPlacements = route.stream().mapToInt(step -> step.blocksToPlace().size()).sum();
        bestWaypointDistance = Double.POSITIVE_INFINITY;
        lastProgressNanos = System.nanoTime();
        detail = routeDetail;
        state = route.size() <= 1 ? "settling" : "running";
    }

    public synchronized void followDiffuserRoute(Vec3d goal, MotorSource source, double radius,
        Set<BlockPos> protectedBlocks, VoxelRoutePlanner.Result route, QuantizedStanceGoal stance,
        boolean allowPlacement, boolean allowDigging) {
        followPlannedRoute(goal, source, radius, allowDigging, protectedBlocks, allowPlacement,
            route, "physics_diffuser_route", false);
        quantizedStanceGoal = stance;
        diffuserRoute = true;
    }

    private Optional<BlockPos> findReachableGoal(
        MinecraftClient client,
        List<BlockPos> candidateGoals,
        boolean allowDigging,
        Set<BlockPos> preservedBlocks
    ) {
        return findReachableGoal(client, candidateGoals, allowDigging, preservedBlocks, true);
    }

    private Optional<BlockPos> findReachableGoal(
        MinecraftClient client,
        List<BlockPos> candidateGoals,
        boolean allowDigging,
        Set<BlockPos> preservedBlocks,
        boolean allowPlacement
    ) {
        if (client.player == null || client.world == null || candidateGoals == null || candidateGoals.isEmpty()) {
            planningPending = false;
            lastPlanningReason = "NO_GOAL_CANDIDATES";
            return Optional.empty();
        }
        List<BlockPos> goals = candidateGoals.stream()
            .filter(candidate -> candidate != null)
            .map(BlockPos::toImmutable)
            .distinct()
            .toList();
        if (goals.isEmpty()) return Optional.empty();

        MinecraftTerrain terrain = new MinecraftTerrain(
            client, allowDigging, true, true, preservedBlocks, allowPlacement);
        BlockPos requestedStart = playerFeet(client);
        VoxelRoutePlanner.Result result = advanceQuery(client, terrain, requestedStart, goals,
            4096, 48, 32, null);
        if (result.status() == VoxelRoutePlanner.Status.SEARCHING) return Optional.empty();
        BlockPos reportedGoal = result.found()
            ? result.steps().getLast().feet()
            : goals.getFirst();
        recordPathPlanAttempt(
            client,
            (allowDigging ? "probe_any_" : "probe_any_no_dig_") + goals.size(),
            requestedStart,
            reportedGoal,
            allowDigging,
            preservedBlocks,
            terrain,
            result,
            false
        );
        return result.found() ? Optional.of(result.steps().getLast().feet()) : Optional.empty();
    }

    @Override
    public synchronized RouteProbe probeWithoutDigging(MinecraftClient client, Vec3d probeGoal) {
        return probe(client, probeGoal, false, Set.of());
    }

    @Override
    public synchronized RouteProbe probePreserving(
        MinecraftClient client,
        Vec3d probeGoal,
        Set<BlockPos> preservedBlocks
    ) {
        return probe(client, probeGoal, true, preservedBlocks);
    }

    private RouteProbe probe(MinecraftClient client, Vec3d probeGoal, boolean allowDigging) {
        return probe(client, probeGoal, allowDigging, Set.of());
    }

    private RouteProbe probe(
        MinecraftClient client,
        Vec3d probeGoal,
        boolean allowDigging,
        Set<BlockPos> preservedBlocks
    ) {
        if (client.player == null || client.world == null) {
            return new RouteProbe(false, 0, 0, 0, 0, Double.POSITIVE_INFINITY, "BODY_NOT_IN_WORLD");
        }
        Set<BlockPos> immutablePreserved = immutablePositions(preservedBlocks);
        MinecraftTerrain terrain = new MinecraftTerrain(client, allowDigging, true, true, immutablePreserved);
        BlockPos requestedStart = playerFeet(client);
        BlockPos requestedGoal = BlockPos.ofFloored(probeGoal);
        VoxelRoutePlanner.Result result = advanceQuery(client, terrain, requestedStart, List.of(requestedGoal),
            2048, 48, 32, null);
        if (result.status() != VoxelRoutePlanner.Status.SEARCHING) recordPathPlanAttempt(
            client,
            "probe",
            requestedStart,
            requestedGoal,
            allowDigging,
            immutablePreserved,
            terrain,
            result,
            false
        );
        return new RouteProbe(
            result.found(),
            result.steps().size(),
            (int) result.steps().stream().filter(step -> step.move() == VoxelRoutePlanner.Move.SWIM).count(),
            (int) result.steps().stream().filter(step -> !step.blocksToPlace().isEmpty()).count(),
            result.expanded(),
            result.cost(),
            result.reason()
        );
    }

    private void plan(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        long started = System.nanoTime();
        MinecraftTerrain terrain = new MinecraftTerrain(
            client, allowRouteDigging, !primitiveRouteCosts,
            allowSprintJumpTransition && !primitiveRouteCosts,
            preservedRouteBlocks, allowRoutePlacement, primitiveRouteCosts);
        BlockPos requestedStart = playerFeet(client);
        BlockPos requestedGoal = quantizedStanceGoal == null
            ? BlockPos.ofFloored(goal)
            : quantizedStanceGoal.feet();
        Optional<VoxelRoutePlanner.Result> direct = !localTraversal && anyAngleWalking
            && requestedStart.getSquaredDistance(requestedGoal) <= (double) routeHorizontalRadius * routeHorizontalRadius
            ? WalkRouteRefiner.direct(dryWalkingTerrain(client, terrain), requestedStart, requestedGoal, client.player.getX(), client.player.getZ())
            : Optional.empty();
        VoxelRoutePlanner.Result result;
        if (direct.isPresent()) {
            queries.clear();
            planningPending = false;
            result = direct.get();
            lastPlanningReason = "FOUND:" + result.reason();
        } else result = advanceQuery(client, terrain, requestedStart, List.of(requestedGoal),
            routeMaxExpanded, routeHorizontalRadius, routeVerticalRadius, null, routeDestinationFilter);
        planningMillis = Math.max(0L, (System.nanoTime() - started) / 1_000_000L);
        expanded = result.expanded();
        if (result.status() == VoxelRoutePlanner.Status.SEARCHING) {
            detail = "planning_pending";
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
            return;
        }
        if (!localTraversal && anyAngleWalking && result.found()) {
            result = WalkRouteRefiner.refine(dryWalkingTerrain(client, terrain), result, client.player.getX(), client.player.getZ());
        }
        recordPathPlanAttempt(
            client,
            "execute",
            requestedStart,
            requestedGoal,
            allowRouteDigging,
            preservedRouteBlocks,
            terrain,
            result,
            true
        );
        expanded = result.expanded();
        routeCost = result.cost();
        if (!result.found()) {
            fail(bus, nowNanos, "route_" + result.status().name().toLowerCase() + ":" + result.reason());
            return;
        }
        route = VoxelRoutePlanner.executablePrefix(result.steps());
        routePartial = route.size() < result.steps().size();
        if (routeDisplay != null || resourceRouteDisplay != null) publishRouteDisplay(RouteVisualization.found(result, route.size()));
        waypointIndex = Math.min(1, route.size());
        plannedBreaks = route.stream().mapToInt(step -> step.blocksToBreak().size()).sum();
        plannedPlacements = route.stream().mapToInt(step -> step.blocksToPlace().size()).sum();
        bestWaypointDistance = Double.POSITIVE_INFINITY;
        lastProgressNanos = nowNanos;
        detail = "route_found";
        state = route.size() <= 1 ? "settling" : "running";
    }

    private void navigate(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        if (waypointIndex >= route.size()) {
            if (continueAfterObservedEdit(bus, nowNanos)) return;
            state = "settling";
            detail = "route_complete_settling";
            settle(client, bus, nowNanos);
            return;
        }
        VoxelRoutePlanner.RouteStep waypoint;
        double dy;
        double horizontal;
        while (true) {
            if (waypointIndex >= route.size()) {
                if (continueAfterObservedEdit(bus, nowNanos)) return;
                state = "settling";
                detail = "route_complete_settling";
                settle(client, bus, nowNanos);
                return;
            }
            waypoint = route.get(waypointIndex);
            routeMove = waypoint.move().name().toLowerCase();
            if (localTraversal && !LocalTraversalPlanner.canTraverse(
                new com.wavy.andynative.conceptpath.MinecraftConceptWorld(client), route.get(waypointIndex - 1).feet(), waypoint)) {
                replanOrFail(client, bus, nowNanos, "local_traversal_terrain_changed");
                return;
            }

            if (isStraightDownStep(route.get(waypointIndex - 1).feet(), waypoint)) {
                forwardEngaged = false;
                executeDigDown(client, bus, waypoint, nowNanos);
                return;
            }
            if (functionDuty != null) functionDuty.beginStep(functionWorldTick, waypointIndex,
                route.get(waypointIndex - 1).feet(), waypoint, false);

            if (waypoint.move() == VoxelRoutePlanner.Move.SLOW_BRIDGE) {
                forwardEngaged = false;
                executeSlowBridge(client, bus, waypoint, nowNanos);
                return;
            }
            if (waypoint.motion() != null && waypoint.motion().launch() != null) {
                followDiffuserJump(client, bus, waypoint, nowNanos);
                return;
            }
            if (waypoint.move() == VoxelRoutePlanner.Move.SPRINT_JUMP) {
                forwardEngaged = false;
                executeSprintJump(client, bus, waypoint, nowNanos);
                return;
            }

            BlockPos obstruction = firstObstruction(client, waypoint.blocksToBreak());
            if (diggingBlock != null && !hasMiningObstruction(client, diggingBlock)) {
                completedBreaks++;
                diggingBlock = null;
                digAim = null;
                digAcquisition.reset();
                lastProgressNanos = nowNanos;
            }
            if (obstruction != null) {
                forwardEngaged = false;
                dig(client, bus, obstruction, nowNanos);
                return;
            }
            if (placeUpLandingSupport != null) {
                waitForPlaceUpLanding(client, bus, waypoint, nowNanos);
                return;
            }
            BlockPos placement = firstMissingPlacement(client, waypoint.blocksToPlace());
            if (placement == null
                && waypoint.move() == VoxelRoutePlanner.Move.PLACE_UP
                && placingBlock != null) {
                towerSkill.tick(new TowerBlockSkillFollower.Observation(
                    true,
                    client.player.isOnGround(),
                    client.player.getY(),
                    client.player.getVelocity().y,
                    true,
                    true
                ));
                completedPlacements++;
                scaffoldMaterials.placed();
                BlockPos verifiedSupport = placingBlock;
                placingBlock = null;
                placingItem = "";
                lastPlacementUseNanos = 0L;
                inventoryAutomation.reset();
                lastProgressNanos = nowNanos;
                beginPlaceUpLanding(verifiedSupport, nowNanos);
                waitForPlaceUpLanding(client, bus, waypoint, nowNanos);
                return;
            }
            if (placement != null) {
                forwardEngaged = false;
                placeSupport(client, bus, placement, waypoint.move(), nowNanos);
                return;
            }
            if (!isWaypointClear(client, waypoint)) {
                forwardEngaged = false;
                replanOrFail(client, bus, nowNanos, "route_changed_before_waypoint");
                return;
            }
            if (anyAngleWalking && waypoint.move() == VoxelRoutePlanner.Move.WALK
                && waypointIndex > 0 && longWalk(route.get(waypointIndex - 1).feet(), waypoint.feet())
                && !liveWalkingCorridorClear(client, waypoint.feet())) {
                forwardEngaged = false;
                replanOrFail(client, bus, nowNanos, "walking_shortcut_corridor_changed");
                return;
            }
            if (waypoint.move() == VoxelRoutePlanner.Move.SWIM
                && client.player.horizontalCollision
                && nowNanos - lastProgressNanos >= SWIM_COLLISION_REPLAN_NANOS) {
                forwardEngaged = false;
                replanOrFail(client, bus, nowNanos, "swim_corridor_collision");
                return;
            }

            Vec3d waypointCenter = waypoint.position();
            double waypointDx = waypointCenter.x - client.player.getX();
            double waypointDz = waypointCenter.z - client.player.getZ();
            dy = waypointCenter.y - client.player.getY();
            horizontal = Math.hypot(waypointDx, waypointDz);
            remaining = horizontalDistanceToGoal(client);
            if (!reachedWaypoint(client, waypoint, horizontal, dy)) break;

            // Do not inject a one-tick key release between adjacent route cells.
            // On a clear run that turned one W/SPRINT hold into 0.1-0.3 second
            // pulses. Advance immediately and resolve the next steering target in
            // this same client tick.
            waypointIndex++;
            bestWaypointDistance = Double.POSITIVE_INFINITY;
            lastProgressNanos = nowNanos;
            diggingBlock = null;
            placingBlock = null;
            placingItem = "";
            lastPlacementUseNanos = 0L;
            cancelMotorSkills();
            inventoryAutomation.reset();
        }

        double waypointDistance = Math.sqrt(horizontal * horizontal + dy * dy);
        if (waypointDistance + 0.035 < bestWaypointDistance) {
            bestWaypointDistance = waypointDistance;
            lastProgressNanos = nowNanos;
        } else if (nowNanos - lastProgressNanos > STUCK_TIMEOUT_NANOS) {
            replanOrFail(client, bus, nowNanos, "waypoint_progress_timeout");
            return;
        }

        // Aim down the current clear straight segment instead of repeatedly at
        // the center of every individual voxel. This keeps the heading stable on
        // open ground while retaining exact per-node checks for turns and hazards.
        int steeringIndex = straightLookaheadIndex(client);
        if (shouldLookPastVerticalWaypoint(
            waypoint.move(),
            horizontal,
            dy,
            waypointIndex + 1 < route.size()
        )) {
            steeringIndex = waypointIndex + 1;
        }
        VoxelRoutePlanner.RouteStep steeringWaypoint = route.get(steeringIndex);
        Vec3d steeringCenter = steeringWaypoint.position();
        double dx = steeringCenter.x - client.player.getX();
        double dz = steeringCenter.z - client.player.getZ();
        float desiredYaw = (float) Math.toDegrees(Math.atan2(-dx, dz));
        float yawError = (float) NativeLookController.shortestYawError(desiredYaw, client.player.getYaw());
        double rawDx = NativeLookController.yawCounts(client, yawError);
        boolean maintainSwimControls = shouldMaintainSwimControls(
            waypoint.move() == VoxelRoutePlanner.Move.SWIM,
            client.player.isTouchingWater(),
            client.player.isSubmergedInWater(),
            client.player.isSwimming()
        );
        // Water changes the movement mode, not the steering contract. Forcing
        // forward merely because Andy touched water made him sprint-swim into a
        // wall or the gravel floor while the camera was still turning. Once the
        // route heading is aligned, clear swim segments still keep W held.
        forwardEngaged = maintainSwimControls
            ? shouldDriveSwimForward(yawError, forwardEngaged, client.player.horizontalCollision)
            : shouldDriveForward(yawError, forwardEngaged);
        double rawDy = maintainSwimControls
            ? swimPitchCounts(client, horizontal, dy)
            : levelPitchCounts(client);
        boolean jump = (waypoint.move() == VoxelRoutePlanner.Move.STEP_UP
            || waypoint.move() == VoxelRoutePlanner.Move.DIG_UP
            || waypoint.move() == VoxelRoutePlanner.Move.PLACE_UP)
            || (maintainSwimControls && dy > 0.20)
            || (client.player.horizontalCollision && client.player.isOnGround());
        boolean recordedFinalApproachSneak = shouldReplayRecordedSneak(
            quantizedStanceGoal,
            waypointIndex,
            route.size()
        );
        boolean sprint = !recordedFinalApproachSneak && forwardEngaged
            && (maintainSwimControls && allowWaterThrust
                || (waypoint.move() == VoxelRoutePlanner.Move.WALK
                    && shouldSprint(straightRunLength(), remaining)));
        // Route-derived sneak is the downward swim control only after water
        // contact. The separate recordedFinalApproachSneak flag comes from the
        // selected motor episode, not from terrain classification.
        boolean descend = shouldDescendInWater(
            dy,
            client.player.isTouchingWater(),
            client.player.isSubmergedInWater(),
            client.player.isSwimming()
        );
        boolean run = waypoint.motion() != null && waypoint.motion().run() && !recordedFinalApproachSneak
            && forwardEngaged && Math.abs(yawError) < 8 && horizontal >= 4.8
            && (!client.player.isOnGround() && diffuserRun != null
                || client.player.isOnGround() && com.wavy.andynative.diffuser.ResourceDiffuser.canRun(client, steeringCenter));
        if (run) {
            var held = diffuserRun(client).tick();
            jump = held.jump();
            sprint = held.sprint();
        } else if (client.player.isOnGround()) releaseDiffuserRun();
        if (waypoint.motion() != null && waypoint.move() == VoxelRoutePlanner.Move.WALK
            && !run && !maintainSwimControls) jump = false;
        detail = run ? "diffuser_run_motor" : "following_route";
        bus.submit(motorSource, new MotorSnapshot(
            forwardEngaged, false, false, false, jump, sprint,
            recordedFinalApproachSneak || descend, false, false,
            -1, rawDx, rawDy
        ), nowNanos);
    }

    private com.wavy.andynative.motor.RunMotor diffuserRun(MinecraftClient client) {
        if (diffuserRun == null) {
            diffuserRun = new com.wavy.andynative.motor.RunMotor();
            if (functionDuty != null) functionDuty.motorCall(client.world.getTime(),
                "run()", "RunMotor", "physics diffuser sprint-jump");
        }
        return diffuserRun;
    }

    private void releaseDiffuserRun() {
        if (diffuserRun != null) diffuserRun.release();
        diffuserRun = null;
    }

    private void followDiffuserJump(MinecraftClient client, MotorIntentBus bus,
        VoxelRoutePlanner.RouteStep waypoint, long now) {
        var position = client.player.getEntityPos();
        var target = waypoint.position();
        var planned = waypoint.motion().launch();
        double horizontal = target.subtract(position).horizontalLength();
        if (diffuserJumpAirborne && client.player.isOnGround()) {
            if (horizontal <= .65 && Math.abs(position.y - target.y) <= .2) advanceMotorSkillWaypoint(now);
            else replanOrFail(client, bus, now, "diffuser_jump_landing_missed");
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, now);
            return;
        }
        if (now - lastProgressNanos > STUCK_TIMEOUT_NANOS || !isWaypointClear(client, waypoint)) {
            replanOrFail(client, bus, now, "diffuser_jump_unavailable");
            return;
        }
        if (diffuserJumpLaunch == null && client.player.isOnGround()) {
            diffuserJumpLaunch = com.wavy.andynative.diffuser.ResourceDiffuser.liveJump(client, target, planned);
            if (diffuserJumpLaunch == null) {
                var takeoffOffset = planned.takeoff().subtract(position);
                if (Math.abs(takeoffOffset.y) > .22 || takeoffOffset.horizontalLength() <= .12
                    || takeoffOffset.horizontalLength() > 1.0) {
                    replanOrFail(client, bus, now, "diffuser_jump_no_live_landing");
                    return;
                }
                var aim = NativeLookController.aimAt(client, planned.takeoff().add(0, client.player.getEyeY() - client.player.getY(), 0));
                detail = "diffuser_jump_recover_takeoff";
                bus.submit(motorSource, new MotorSnapshot(aim.aligned(6), false, false, false,
                    false, false, true, false, false, -1, aim.mouseDx(), aim.mouseDy()), now);
                return;
            }
        }
        if (diffuserJumpLaunch == null) {
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, now);
            return;
        }
        double yawError = NativeLookController.shortestYawError(diffuserJumpLaunch.yaw(), client.player.getYaw());
        if (!diffuserJumpStarted && client.player.isOnGround() && Math.abs(yawError) <= 3) {
            if (!com.wavy.andynative.diffuser.ResourceDiffuser.matchesLiveJump(client, target, diffuserJumpLaunch.sprint())) {
                diffuserJumpLaunch = null;
                bus.submit(motorSource, MotorSnapshot.NEUTRAL, now);
                return;
            }
            recordPathPlanEvent(client, "diffuser_jump_validated", "live arc reaches planned landing");
            diffuserJumpStarted = true;
        }
        boolean sprint = diffuserJumpLaunch.sprint();
        diffuserJumpAirborne |= diffuserJumpStarted && !client.player.isOnGround();
        detail = diffuserJumpStarted ? "diffuser_jump_motor" : "diffuser_jump_align";
        bus.submit(motorSource, new MotorSnapshot(diffuserJumpStarted, false, false, false,
            diffuserJumpStarted && !diffuserJumpAirborne, sprint && diffuserJumpStarted, false, false, false,
            -1, NativeLookController.yawCounts(client, yawError), levelPitchCounts(client)), now);
    }

    private void executeSlowBridge(
        MinecraftClient client,
        MotorIntentBus bus,
        VoxelRoutePlanner.RouteStep waypoint,
        long nowNanos
    ) {
        if (waypointIndex <= 0 || waypoint.blocksToPlace().size() != 1) {
            replanOrFail(client, bus, nowNanos, "invalid_slow_bridge_step");
            return;
        }
        BlockPos takeoff = route.get(waypointIndex - 1).feet();
        BlockPos destination = waypoint.feet();
        BlockPos support = waypoint.blocksToPlace().get(0);
        if (!isBodyClear(client, destination)) {
            replanOrFail(client, bus, nowNanos, "slow_bridge_corridor_changed");
            return;
        }
        if (!slowBridgeSkill.isActive()) {
            slowBridgeSkill.begin(takeoff, destination);
            placingBlock = support.toImmutable();
            placingItem = routeEquipment.placementItem(client, support, diffuserRoute);
            inventoryAutomation.reset();
            lastProgressNanos = nowNanos;
        }

        boolean placed = isPlacedSupport(client, support);
        int hotbar = -1;
        if (!placed) {
            String item = placingItem;
            if (item.isBlank()) {
                replanOrFail(client, bus, nowNanos, "slow_bridge_material_unavailable");
                return;
            }
            NativeInventoryAutomation.Outcome outcome = routeEquipment.equip(client, item);
            if (outcome == NativeInventoryAutomation.Outcome.WAITING) {
                detail = "selecting_slow_bridge_block";
                bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
                return;
            }
            if (outcome == NativeInventoryAutomation.Outcome.FAILED) {
                replanOrFail(client, bus, nowNanos,
                    "slow_bridge_block_selection_failed:" + inventoryAutomation.reason());
                return;
            }
            hotbar = inventoryAutomation.readyHotbarSlot();
        }

        int dx = destination.getX() - takeoff.getX();
        int dz = destination.getZ() - takeoff.getZ();
        NativeLookController.Aim aim;
        boolean aimReady;
        if (slowBridgeSkill.aimMode() == SlowBridgeSkillFollower.AimMode.SUPPORT_FACE) {
            Direction face = cardinalDirection(dx, dz);
            BlockPos clicked = takeoff.down();
            Vec3d preferredAimPoint = Vec3d.ofCenter(clicked).add(
                face.getOffsetX() * 0.499,
                face.getOffsetY() * 0.499,
                face.getOffsetZ() * 0.499
            );
            // Once Andy's eye has overhung the edge, target acquisition tests
            // the face center and four inset alternatives. aimAt then chooses
            // the shortest yaw turn back toward whichever exact face point is
            // raycastable from the server-corrected eye position.
            Vec3d aimPoint = NativeTargeting.findVisibleAimPointFromCurrentEye(
                client,
                clicked,
                preferredAimPoint,
                face
            ).orElse(preferredAimPoint);
            aim = NativeLookController.aimAt(client, aimPoint);
            aimReady = client.crosshairTarget instanceof BlockHitResult hit
                && hit.getBlockPos().equals(clicked)
                && hit.getSide() == face
                && aim.aligned(3.0);
        } else {
            Vec3d forwardPoint = Vec3d.ofBottomCenter(destination).add(
                0.0,
                client.player.getEyePos().y - client.player.getY(),
                0.0
            );
            aim = NativeLookController.aimAt(client, forwardPoint);
            aimReady = aim.aligned(5.0);
        }

        SlowBridgeSkillFollower.Decision decision = slowBridgeSkill.tick(
            new SlowBridgeSkillFollower.Observation(
                placed,
                playerFeet(client),
                client.player.getX(),
                client.player.getZ(),
                aimReady
            )
        );
        if (decision.failed()) {
            replanOrFail(client, bus, nowNanos, "slow_bridge_motor_skill_failed:" + decision.detail());
            return;
        }
        if (decision.succeeded()) {
            completedPlacements++;
            scaffoldMaterials.placed();
            advanceMotorSkillWaypoint(nowNanos);
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
            return;
        }
        detail = decision.detail();
        bus.submit(motorSource, new MotorSnapshot(
            decision.forward(), decision.backward(), false, false,
            false, false, decision.sneak(), false, decision.use(),
            hotbar, aim.mouseDx(), aim.mouseDy()
        ), nowNanos);
    }

    private void executeSprintJump(
        MinecraftClient client,
        MotorIntentBus bus,
        VoxelRoutePlanner.RouteStep waypoint,
        long nowNanos
    ) {
        if (waypointIndex <= 0) {
            replanOrFail(client, bus, nowNanos, "invalid_sprint_jump_step");
            return;
        }
        BlockPos takeoff = route.get(waypointIndex - 1).feet();
        BlockPos destination = waypoint.feet();
        if (!sprintJumpRouteStillClear(client, takeoff, destination)) {
            replanOrFail(client, bus, nowNanos, "sprint_jump_route_changed");
            return;
        }
        if (!sprintJumpSkill.isActive()) {
            sprintJumpSkill.begin(takeoff, destination, client.player.getY());
            lastProgressNanos = nowNanos;
        }

        Vec3d forwardPoint = Vec3d.ofBottomCenter(destination).add(
            0.0,
            client.player.getEyePos().y - client.player.getY(),
            0.0
        );
        NativeLookController.Aim aim = NativeLookController.aimAt(client, forwardPoint);
        SprintJumpSkillFollower.Decision decision = sprintJumpSkill.tick(
            new SprintJumpSkillFollower.Observation(
                playerFeet(client),
                client.player.getX(),
                client.player.getY(),
                client.player.getZ(),
                client.player.getVelocity().y,
                client.player.isOnGround(),
                aim.aligned(5.0)
            )
        );
        if (decision.failed()) {
            replanOrFail(client, bus, nowNanos, "sprint_jump_motor_skill_failed:" + decision.detail());
            return;
        }
        if (decision.succeeded()) {
            advanceMotorSkillWaypoint(nowNanos);
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
            return;
        }
        detail = decision.detail();
        bus.submit(motorSource, new MotorSnapshot(
            decision.forward(), decision.backward(), false, false,
            decision.jump(), decision.sprint(), decision.sneak(), false, false,
            -1, aim.mouseDx(), aim.mouseDy()
        ), nowNanos);
    }

    private void advanceMotorSkillWaypoint(long nowNanos) {
        waypointIndex++;
        bestWaypointDistance = Double.POSITIVE_INFINITY;
        lastProgressNanos = nowNanos;
        diggingBlock = null;
        placingBlock = null;
        placingItem = "";
        lastPlacementUseNanos = 0L;
        clearPlaceUpLanding();
        cancelMotorSkills();
        inventoryAutomation.reset();
    }

    private void beginPlaceUpLanding(BlockPos support, long nowNanos) {
        placeUpLandingSupport = support.toImmutable();
        placeUpLandingStartedNanos = nowNanos;
        forwardEngaged = false;
        cancelMotorSkills();
    }

    private void waitForPlaceUpLanding(
        MinecraftClient client,
        MotorIntentBus bus,
        VoxelRoutePlanner.RouteStep waypoint,
        long nowNanos
    ) {
        if (waypoint.move() != VoxelRoutePlanner.Move.PLACE_UP
            || !waypoint.blocksToPlace().contains(placeUpLandingSupport)
            || !isPlacedSupport(client, placeUpLandingSupport)) {
            replanOrFail(client, bus, nowNanos, "place_up_support_changed_while_landing");
            return;
        }
        if (placeUpLandingSatisfied(
            client.player.isOnGround(),
            client.player.supportingBlockPos,
            placeUpLandingSupport
        )) {
            detail = "place_up_landed_on_verified_support";
            advanceMotorSkillWaypoint(nowNanos);
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
            return;
        }
        if (nowNanos - placeUpLandingStartedNanos > STUCK_TIMEOUT_NANOS) {
            replanOrFail(client, bus, nowNanos, "place_up_landing_timeout");
            return;
        }
        detail = "waiting_to_land_on_placed_support";
        bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
    }

    static boolean placeUpLandingSatisfied(
        boolean onGround,
        Optional<BlockPos> actualSupport,
        BlockPos placedSupport
    ) {
        return onGround
            && actualSupport.isPresent()
            && actualSupport.get().equals(placedSupport);
    }

    private void clearPlaceUpLanding() {
        placeUpLandingSupport = null;
        placeUpLandingStartedNanos = 0L;
    }

    private static Direction cardinalDirection(int dx, int dz) {
        if (dx > 0 && dz == 0) return Direction.EAST;
        if (dx < 0 && dz == 0) return Direction.WEST;
        if (dz > 0 && dx == 0) return Direction.SOUTH;
        if (dz < 0 && dx == 0) return Direction.NORTH;
        throw new IllegalArgumentException("direction is not cardinal: " + dx + "," + dz);
    }

    private static boolean sprintJumpRouteStillClear(
        MinecraftClient client,
        BlockPos takeoff,
        BlockPos destination
    ) {
        int deltaX = destination.getX() - takeoff.getX();
        int deltaZ = destination.getZ() - takeoff.getZ();
        int distance = Math.abs(deltaX) + Math.abs(deltaZ);
        if (destination.getY() != takeoff.getY()
            || (deltaX != 0 && deltaZ != 0)
            || distance < 2
            || distance > 4
            || !isPlacedSupport(client, takeoff.down())
            || !isPlacedSupport(client, destination.down())
            || !isBodyClear(client, destination)) {
            return false;
        }
        int dx = Integer.signum(deltaX);
        int dz = Integer.signum(deltaZ);
        for (int step = 1; step <= Math.max(0, distance - 2); step++) {
            BlockPos runway = takeoff.add(-dx * step, 0, -dz * step);
            if (!isBodyClear(client, runway) || !isPlacedSupport(client, runway.down())) {
                return false;
            }
        }
        for (int step = 1; step < distance; step++) {
            BlockPos corridor = takeoff.add(dx * step, 0, dz * step);
            if (!isPassable(client, corridor)
                || !isPassable(client, corridor.up())
                || !isPassable(client, corridor.up(2))) {
                return false;
            }
        }
        return isPassable(client, destination.up(2));
    }

    static boolean isStraightDownStep(BlockPos from, VoxelRoutePlanner.RouteStep step) {
        if (step.move() != VoxelRoutePlanner.Move.DIG_DOWN || !step.blocksToPlace().isEmpty()) return false;
        if (step.motion() == null)
            return step.feet().equals(from.down()) && step.blocksToBreak().equals(List.of(step.feet()));
        int depth = from.getY() - step.feet().getY();
        return depth >= 1 && depth <= 3 && step.feet().equals(from.down(depth))
            && step.blocksToBreak().equals(List.of(from.down()));
    }

    private void executeDigDown(MinecraftClient client, MotorIntentBus bus,
        VoxelRoutePlanner.RouteStep waypoint, long nowNanos) {
        BlockPos floor = waypoint.feet();
        MinecraftTerrain terrain = new MinecraftTerrain(client, allowRouteDigging,
            false, false, preservedRouteBlocks, false);
        BlockPos cut = waypoint.blocksToBreak().getFirst();
        boolean obstructed = hasMiningObstruction(client, cut);
        if (!terrain.hasSupport(floor.down())
            || obstructed && (!Double.isFinite(terrain.breakCost(cut))
                || waypoint.motion() != null && !com.wavy.andynative.diffuser.ResourceDiffuser.safeShaftEdit(client, cut))) {
            replanOrFail(client, bus, nowNanos, "digdown_terrain_changed");
            return;
        }
        if (routeDigDownFloor == null) {
            BlockPos from = route.get(waypointIndex - 1).feet();
            if (!playerFeet(client).equals(from)) {
                replanOrFail(client, bus, nowNanos, "digdown_start_changed");
                return;
            }
            if (waypoint.motion() != null) {
                if (diffuserShaftAlignment == null) {
                    diffuserShaftAlignment = com.wavy.andynative.motor.AlignFunction.align();
                    if (functionDuty != null) functionDuty.motorCall(functionWorldTick, "align()", "AlignFunction",
                        "physics diffuser shaft " + from.toShortString());
                }
                var observation = com.wavy.andynative.task.NativeColumnAlignment.observe(client, from, false, false);
                var alignment = diffuserShaftAlignment.tick(new com.wavy.andynative.motor.AlignFunction.Observation(
                    observation.centered(), observation.moveTowardCenter(), observation.aim().mouseDx(), observation.aim().mouseDy()));
                if (!alignment.completed()) {
                    if (nowNanos - lastProgressNanos > STUCK_TIMEOUT_NANOS) {
                        replanOrFail(client, bus, nowNanos, "diffuser_digdown_alignment_timeout");
                        return;
                    }
                    bus.submit(motorSource, new MotorSnapshot(alignment.forward(), false, false, false,
                        false, false, false, false, false, -1, alignment.mouseDx(), alignment.mouseDy()), nowNanos);
                    return;
                }
                diffuserShaftAlignment = null;
            }
            routeDigDown.startPlannedColumn(from, floor, motorSource, Set.copyOf(waypoint.blocksToBreak()));
            if (functionDuty != null) functionDuty.beginStep(functionWorldTick, waypointIndex, from, waypoint, true);
            routeDigDownFloor = floor;
            routeDigDownBreakObserved = false;
            digStartedNanos = nowNanos;
            lastProgressNanos = nowNanos;
        }
        if (obstructed) {
            BlockState block = client.world.getBlockState(cut);
            String tool = RouteEquipment.bestToolItem(client, block);
            if (!tool.isBlank() || inventoryAutomation.hasActiveRequest()) {
                var outcome = inventoryAutomation.ensureHotbar(client, tool);
                if (outcome == NativeInventoryAutomation.Outcome.WAITING) {
                    detail = "selecting_digdown_tool";
                    bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
                    return;
                }
                if (outcome == NativeInventoryAutomation.Outcome.FAILED) {
                    fail(bus, nowNanos, "digdown_tool_selection_failed:" + inventoryAutomation.reason());
                    return;
                }
            }
            double delta = client.interactionManager == null ? 0.0
                : block.calcBlockBreakingDelta(client.player, client.world, cut);
            long expected = delta > 0 ? (long) (50_000_000.0 / delta) : STUCK_TIMEOUT_NANOS * 4;
            long budget = Math.max(STUCK_TIMEOUT_NANOS * 2,
                Math.min(Duration.ofMinutes(2).toNanos(), expected * 3));
            if (nowNanos - digStartedNanos > budget) {
                replanOrFail(client, bus, nowNanos, "digdown_progress_timeout");
                return;
            }
        } else {
            if (!routeDigDownBreakObserved) {
                routeDigDownBreakObserved = true;
                completedBreaks++;
                lastProgressNanos = nowNanos;
            }
            if (nowNanos - lastProgressNanos > STUCK_TIMEOUT_NANOS) {
                replanOrFail(client, bus, nowNanos, "digdown_landing_timeout");
                return;
            }
        }

        routeDigDown.tick(client, bus);
        JsonObject action = routeDigDown.status();
        detail = "digdown:" + action.get("phase").getAsString();
        if ("failed".equals(action.get("state").getAsString())) {
            fail(bus, nowNanos, "digdown_failed:" + action.get("reason").getAsString());
            return;
        }
        if ("succeeded".equals(action.get("state").getAsString())) {
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
            // feetY changes before a falling body lands. Do not start the next
            // layer until both terrain and the actual grounded stance agree.
            if (!client.player.isOnGround() || !playerFeet(client).equals(floor)
                || Math.abs(client.player.getY() - floor.getY()) > 0.1
                || !isBodyClear(client, floor)) return;
            inventoryAutomation.reset();
            routeDigDownFloor = null;
            lastProgressNanos = nowNanos;
            waypointIndex++;
            detail = "digdown_landing_verified";
        }
    }

    private void dig(MinecraftClient client, MotorIntentBus bus, BlockPos block, long nowNanos) {
        if (!block.equals(diggingBlock)) {
            diggingBlock = block.toImmutable();
            digAcquisition.reset();
            digAim = null;
            digStartedNanos = nowNanos;
            inventoryAutomation.reset();
            lastProgressNanos = nowNanos;
        }
        BlockState targetState = client.world.getBlockState(block);
        double breakDelta = client.interactionManager == null ? 0.0
            : targetState.calcBlockBreakingDelta(client.player, client.world, block);
        long expectedNanos = breakDelta > 0 ? (long) (50_000_000.0 / breakDelta) : STUCK_TIMEOUT_NANOS * 4;
        long digBudget = Math.max(STUCK_TIMEOUT_NANOS * 2, Math.min(Duration.ofMinutes(2).toNanos(), expectedNanos * 3));
        if (nowNanos - digStartedNanos > digBudget) {
            replanOrFail(client, bus, nowNanos, "dig_progress_timeout");
            return;
        }
        if (!hasMiningObstruction(client, block)) {
            completedBreaks++;
            diggingBlock = null;
            inventoryAutomation.reset();
            lastProgressNanos = nowNanos;
            return;
        }
        String tool = RouteEquipment.bestToolItem(client, targetState);
        if (targetState.isToolRequired() && tool.isBlank() && !inventoryAutomation.hasActiveRequest()) {
            fail(bus, nowNanos, "route_tool_required:" + blockId(targetState));
            return;
        }
        int hotbar = -1;
        if (!tool.isBlank() || inventoryAutomation.hasActiveRequest()) {
            NativeInventoryAutomation.Outcome outcome = inventoryAutomation.ensureHotbar(client, tool);
            if (outcome == NativeInventoryAutomation.Outcome.WAITING) {
                detail = "selecting_route_tool";
                bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
                return;
            }
            if (outcome == NativeInventoryAutomation.Outcome.FAILED) {
                fail(bus, nowNanos, "route_tool_selection_failed:" + inventoryAutomation.reason());
                return;
            }
            hotbar = inventoryAutomation.readyHotbarSlot();
        }
        if (preservedRouteBlocks.contains(block) || PROTECTED_BLOCKS.contains(blockId(targetState))
            || targetState.getHardness(client.world, block) < 0) {
            replanOrFail(client, bus, nowNanos, "dig_target_changed_or_protected");
            return;
        }
        digAim = digAcquisition.acquireAimFromCurrentEye(client, block,
            digAim == null ? Vec3d.ofCenter(block) : digAim, null).orElse(null);
        if (digAim == null) {
            var plant = NativeTargeting.findClearablePlantAimFromCurrentEye(client, block)
                .filter(hit -> !preservedRouteBlocks.contains(hit.position())
                    && (constructionRequirements == null || constructionRequirements.restorationCost(hit.position()) == 0));
            if (plant.isPresent()) {
                var obstruction = plant.get();
                var aim = NativeLookController.aimAt(client, obstruction.aim());
                boolean hitsPlant = client.crosshairTarget instanceof BlockHitResult hit
                    && hit.getBlockPos().equals(obstruction.position());
                detail = "clearing_route_plant";
                bus.submit(motorSource, new MotorSnapshot(false, false, false, false, false, false, false,
                    aim.aligned(3.0) && hitsPlant, false, hotbar, aim.mouseDx(), aim.mouseDy()), nowNanos);
                return;
            }
            // The obstruction list is only a prediction. Retry local geometry
            // promptly; never hold a center ray through a restored upper lip.
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
            detail = "route_target_occluded";
            if (digAcquisition.shouldReposition(true, false)) {
                replanOrFail(client, bus, nowNanos, "route_target_occluded");
            }
            return;
        }
        NativeLookController.Aim aim = NativeLookController.aimAt(client, digAim);
        boolean raycastMatches = client.crosshairTarget instanceof BlockHitResult hit
            && hit.getBlockPos().equals(block);
        boolean attack = aim.aligned(3.0) && raycastMatches;
        detail = attack ? "digging_route" : "aligning_route_dig";
        bus.submit(motorSource, new MotorSnapshot(
            false, false, false, false, false, false, false,
            attack, false, hotbar, aim.mouseDx(), aim.mouseDy()
        ), nowNanos);
    }

    private void placeSupport(
        MinecraftClient client,
        MotorIntentBus bus,
        BlockPos block,
        VoxelRoutePlanner.Move move,
        long nowNanos
    ) {
        if (!block.equals(placingBlock)) {
            placingBlock = block.toImmutable();
            placingItem = "";
            inventoryAutomation.reset();
            lastPlacementUseNanos = 0L;
            lastProgressNanos = nowNanos;
            cancelMotorSkills();
            primitiveTowerFallback = false;
            if (move == VoxelRoutePlanner.Move.PLACE_UP && functionDuty != null) functionDuty.motorCall(client.world.getTime(),
                "isaligned()", "IsAlignedFunction", Boolean.toString(com.wavy.andynative.motor.IsAlignedFunction.isAligned(client.player.getBoundingBox(), block)));
        }
        if (isPlacedSupport(client, block)) {
            if (move == VoxelRoutePlanner.Move.PLACE_UP) {
                towerSkill.tick(new TowerBlockSkillFollower.Observation(
                    true,
                    client.player.isOnGround(),
                    client.player.getY(),
                    client.player.getVelocity().y,
                    true,
                    true
                ));
            }
            completedPlacements++;
            scaffoldMaterials.placed();
            if (move == VoxelRoutePlanner.Move.PLACE_UP) {
                beginPlaceUpLanding(block, nowNanos);
            }
            placingBlock = null;
            placingItem = "";
            inventoryAutomation.reset();
            lastPlacementUseNanos = 0L;
            lastProgressNanos = nowNanos;
            return;
        }
        if (nowNanos - lastProgressNanos > STUCK_TIMEOUT_NANOS * 4) {
            replanOrFail(client, bus, nowNanos, "placement_progress_timeout");
            return;
        }
        if (move == VoxelRoutePlanner.Move.PLACE_UP) {
            boolean aligned = com.wavy.andynative.motor.IsAlignedFunction.isAligned(client.player.getBoundingBox(), block);
            if (towerAlignment != null || !aligned) {
                if (!client.player.isOnGround()) { bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos); return; }
                if (towerAlignment == null) {
                    towerAlignment = com.wavy.andynative.motor.AlignFunction.align();
                    if (functionDuty != null) functionDuty.motorCall(client.world.getTime(), "align()", "AlignFunction", block.toShortString());
                }
                var a = com.wavy.andynative.task.NativeColumnAlignment.observe(client, block, false, false);
                var d = towerAlignment.tick(new com.wavy.andynative.motor.AlignFunction.Observation(
                    a.centered(), a.moveTowardCenter(), a.aim().mouseDx(), a.aim().mouseDy()));
                if (!d.completed()) {
                    detail = "centering_before_route_tower";
                    bus.submit(motorSource, new MotorSnapshot(d.forward(), false, false, false, false, false,
                        false, false, false, -1, d.mouseDx(), d.mouseDy()), nowNanos); return;
                }
                towerAlignment = null;
            }
            if (primitiveTower == null && towerSkill.status().get("phase").getAsString().equals("idle")) {
                if (!client.player.isOnGround()) { bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos); return; }
                if (!client.world.isSpaceEmpty(client.player, client.player.getBoundingBox().stretch(0, 1.01, 0))) {
                    replanOrFail(client, bus, nowNanos, "tower_headroom_blocked"); return;
                }
            }
        }
        if (placingItem.isBlank()) placingItem = routeEquipment.placementItem(client, block, diffuserRoute);
        String item = placingItem;
        if (item.isBlank()) {
            replanOrFail(client, bus, nowNanos, "placement_material_unavailable");
            return;
        }
        NativeInventoryAutomation.Outcome outcome = routeEquipment.equip(client, item);
        if (outcome == NativeInventoryAutomation.Outcome.WAITING) {
            detail = "selecting_route_placement_block";
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
            return;
        }
        if (outcome == NativeInventoryAutomation.Outcome.FAILED) {
            replanOrFail(client, bus, nowNanos, "placement_block_selection_failed:" + inventoryAutomation.reason());
            return;
        }
        PlacementFace face = placementFace(client, block);
        if (face == null) {
            replanOrFail(client, bus, nowNanos, "placement_support_changed");
            return;
        }
        Vec3d aimPoint = Vec3d.ofCenter(face.clicked()).add(
            face.face().getOffsetX() * 0.499,
            face.face().getOffsetY() * 0.499,
            face.face().getOffsetZ() * 0.499
        );
        NativeLookController.Aim aim = move == VoxelRoutePlanner.Move.PLACE_UP && face.face() == Direction.UP
            ? NativeLookController.aimVertical(client, false) : NativeLookController.aimAt(client, aimPoint);
        boolean raycastMatches = client.crosshairTarget instanceof BlockHitResult hit
            && hit.getBlockPos().equals(face.clicked())
            && hit.getSide() == face.face();
        boolean tower = move == VoxelRoutePlanner.Move.PLACE_UP;
        boolean playerClear = !client.player.getBoundingBox().intersects(new Box(block));
        boolean ready = aim.aligned(3.0) && raycastMatches && (!tower || playerClear);
        if (tower && !primitiveTowerFallback) {
            if (primitiveTower == null) {
                primitiveTower = new com.wavy.andynative.motor.PlannedTowerUp(block.getY(), block.getY() + 1, nowNanos);
                if (functionDuty != null) functionDuty.motorCall(client.world.getTime(),
                    "towerup(" + block.getY() + "," + (block.getY() + 1) + ")", "TowerUpFunction", "equipment_ready:" + placingItem);
            }
            var d = primitiveTower.tick(new com.wavy.andynative.motor.PlannedTowerUp.Observation(
                client.player.getBlockPos().getY(), false, raycastMatches, aim.mouseDx(), aim.mouseDy(), nowNanos));
            if (!d.fallback()) {
                detail = "primitive_towerup:" + d.detail();
                bus.submit(motorSource, new MotorSnapshot(false, false, false, false, d.jump(), false,
                    false, false, d.use(), inventoryAutomation.readyHotbarSlot(), d.mouseDx(), d.mouseDy()), nowNanos); return;
            }
            primitiveTower.cancel(); primitiveTower = null; primitiveTowerFallback = true;
            detail = "primitive_towerup_failed_using_ordinary_tower";
            if (functionDuty != null) functionDuty.motorCall(client.world.getTime(), "ordinary_towerup", "TowerBlockSkillFollower", d.detail());
            bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos); return;
        }
        if (tower) {
            if (towerSkill.status().get("phase").getAsString().equals("idle")) {
                if (!client.player.isOnGround()) { bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos); return; }
                towerSkill.begin(block, client.player.getY());
            }
            TowerBlockSkillFollower.Decision decision = towerSkill.tick(
                new TowerBlockSkillFollower.Observation(
                    false,
                    client.player.isOnGround(),
                    client.player.getY(),
                    client.player.getVelocity().y,
                    playerClear,
                    raycastMatches
                )
            );
            if (decision.failed()) {
                replanOrFail(client, bus, nowNanos, "tower_motor_skill_failed:" + decision.detail());
                return;
            }
            detail = decision.detail();
            bus.submit(motorSource, new MotorSnapshot(
                false, false, false, false,
                decision.jump(),
                false,
                decision.sneak(),
                false,
                decision.use(),
                inventoryAutomation.readyHotbarSlot(),
                aim.mouseDx(),
                aim.mouseDy()
            ), nowNanos);
            return;
        }
        boolean usePulse = ready
            && (lastPlacementUseNanos == 0L
                || nowNanos - lastPlacementUseNanos >= PLACE_PULSE_INTERVAL_NANOS);
        if (usePulse) lastPlacementUseNanos = nowNanos;
        detail = ready
            ? (usePulse ? "placing_route_support" : "waiting_route_place_retry")
            : tower && !playerClear ? "jumping_for_route_placement" : "aligning_route_placement";
        bus.submit(motorSource, new MotorSnapshot(
            false, false, false, false,
            tower,
            false,
            true,
            false,
            usePulse,
            inventoryAutomation.readyHotbarSlot(),
            aim.mouseDx(),
            aim.mouseDy()
        ), nowNanos);
    }

    private void settle(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        remaining = horizontalDistanceToGoal(client);
        double dy = goal.y - client.player.getY();
        if (Math.abs(dy) > 1.25 || remaining > 1.25) {
            replanOrFail(client, bus, nowNanos, "settle_position_drifted");
            return;
        }
        // A* owns only the discrete feet/support contract for an interaction
        // stance. Replay's live raycast controller owns sub-block precision.
        // Requiring both here makes a zero-node route drive forever toward an
        // often collision-impossible recorded point inside the correct cell.
        boolean discreteStanceSatisfied = quantizedStanceGoal == null
            || quantizedStanceGoal.hasRequiredDiscreteStance(client);
        boolean stanceSatisfied = quantizedStanceGoal == null
            ? precisePositionSatisfied(remaining, arrivalRadius)
            : discreteStanceSatisfied;
        boolean recordedFinalApproachSneak = quantizedStanceGoal != null
            && quantizedStanceGoal.replayRecordedSneakOnFinalApproach();

        double speed = Math.hypot(client.player.getVelocity().x, client.player.getVelocity().z);
        settledTicks = stanceSatisfied && speed <= SETTLED_HORIZONTAL_SPEED
            ? settledTicks + 1
            : 0;
        boolean skillSatisfied = settledTicks >= SETTLED_TICKS_REQUIRED;
        if (skillSatisfied) {
            disturbanceCompensator.update(
                remaining, 0.0, false, true, true,
                client.player.isTouchingWater(), allowWaterThrust
            );
            completeRoute(client, bus, nowNanos, "arrived_and_settled");
            return;
        }

        if (!stanceSatisfied) {
            double progressMetric = remaining + (discreteStanceSatisfied ? 0.0 : 1.0);
            if (progressMetric + 0.01 < bestWaypointDistance) {
                bestWaypointDistance = progressMetric;
                lastProgressNanos = nowNanos;
            } else if (nowNanos - lastProgressNanos > STUCK_TIMEOUT_NANOS) {
                replanOrFail(client, bus, nowNanos, "fine_approach_progress_timeout");
                return;
            }
        }

        double dx = goal.x - client.player.getX();
        double dz = goal.z - client.player.getZ();
        double velocityTowardGoal = remaining <= 1.0E-6
            ? 0.0
            : (client.player.getVelocity().x * dx + client.player.getVelocity().z * dz) / remaining;
        float desiredYaw = remaining <= 1.0E-6
            ? client.player.getYaw()
            : (float) Math.toDegrees(Math.atan2(-dx, dz));
        float yawError = (float) NativeLookController.shortestYawError(
            desiredYaw,
            client.player.getYaw()
        );
        double rawDx = NativeLookController.yawCounts(client, yawError);
        boolean disturbanceCorrection = disturbanceCompensator.active()
            && stanceSatisfied
            && velocityTowardGoal < 0.0;
        boolean wantsCorrection = !stanceSatisfied || disturbanceCorrection;
        forwardEngaged = wantsCorrection && shouldDriveForward(yawError, forwardEngaged);
        MovementDisturbanceCompensator.Decision compensation = disturbanceCompensator.update(
            remaining,
            velocityTowardGoal,
            forwardEngaged,
            stanceSatisfied,
            false,
            client.player.isTouchingWater(),
            allowWaterThrust
        );
        boolean sprintAgainstDisturbance = sprintForWaterFineApproach(
            client.player.isTouchingWater(),
            forwardEngaged,
            recordedFinalApproachSneak,
            allowWaterThrust,
            compensation.active()
        );
        detail = forwardEngaged
            ? compensation.active()
                ? "compensating_external_drift"
                : "fine_approach_to_goal"
            : "settling_at_goal";
        bus.submit(motorSource, new MotorSnapshot(
            forwardEngaged, false, false, false, false, sprintAgainstDisturbance,
            recordedFinalApproachSneak, false, false,
            -1, rawDx, levelPitchCounts(client)
        ), nowNanos);
    }

    static boolean sprintForWaterFineApproach(
        boolean touchingWater,
        boolean forward,
        boolean sneaking,
        boolean waterThrustAllowed,
        boolean disturbanceActive
    ) {
        return waterThrustAllowed
            && disturbanceActive
            && touchingWater
            && forward
            && !sneaking;
    }

    static boolean precisePositionSatisfied(double remaining, double requiredRadius) {
        return remaining <= requiredRadius;
    }

    /**
     * Replays a demonstrated control state only on the final route segment.
     * This is intentionally derived from the selected motor episode rather
     * than from terrain type or a global hazard policy.
     */
    static boolean shouldReplayRecordedSneak(
        QuantizedStanceGoal stanceGoal,
        int currentWaypointIndex,
        int routeSize
    ) {
        return stanceGoal != null
            && stanceGoal.replayRecordedSneakOnFinalApproach()
            && routeSize > 0
            && currentWaypointIndex >= routeSize - 1;
    }

    private void replanOrFail(MinecraftClient client, MotorIntentBus bus, long nowNanos, String why) {
        queries.clear();
        if (waypointIndex > 0 && waypointIndex < route.size()) {
            var step = route.get(waypointIndex);
            var edge = new TransitionFailureMemory.Edge(route.get(waypointIndex - 1).feet(), step.feet(), step.move());
            transitionFailures.record(edge, transitionSignature(client, edge.from(), edge.to()), nowNanos);
        }
        if (diffuserRoute || replans >= MAX_REPLANS) {
            recordPathPlanEvent(client, "route_failed", "replan_limit:" + why);
            fail(bus, nowNanos, "replan_limit:" + why);
            return;
        }
        recordPathPlanEvent(client, "replan", why);
        if (functionDuty != null) functionDuty.restart(functionWorldTick, "replan", why);
        replans++;
        inventoryAutomation.closeOpenedScreen(client);
        inventoryAutomation.reset();
        route = List.of();
        routeCost = Double.POSITIVE_INFINITY;
        waypointIndex = 0;
        settledTicks = 0;
        bestWaypointDistance = Double.POSITIVE_INFINITY;
        lastProgressNanos = nowNanos;
        diggingBlock = null;
        placingBlock = null;
        placingItem = "";
        lastPlacementUseNanos = 0L;
        clearPlaceUpLanding();
        cancelMotorSkills();
        forwardEngaged = false;
        state = "planning";
        detail = "replanning:" + why;
        clearRouteDisplay("replanning");
        bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
    }

    private boolean continueAfterObservedEdit(MotorIntentBus bus, long nowNanos) {
        if (!routePartial) return false;
        if (functionDuty != null) {
            functionDuty.completeThrough(functionWorldTick, waypointIndex);
            functionDuty.restart(functionWorldTick, "observe_and_replan", "observed_terrain_edit");
        }
        routePartial = false;
        queries.clear();
        route = List.of();
        waypointIndex = 0;
        state = "planning";
        detail = "observed_edit_replan";
        clearRouteDisplay("observed_edit_replan");
        bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
        return true;
    }

    private static long transitionSignature(MinecraftClient client, BlockPos from, BlockPos to) {
        long signature = 1;
        for (BlockPos origin : List.of(from, to)) {
            for (BlockPos cell : BlockPos.iterate(origin.add(-1, -1, -1), origin.add(1, 2, 1))) {
                signature = 31 * signature + client.world.getBlockState(cell).hashCode();
            }
        }
        for (int i = 0; i < 36; i++) {
            ItemStack stack = client.player.getInventory().getStack(i);
            signature = 31 * signature + java.util.Objects.hash(stack.getItem(), stack.getCount(), stack.getDamage());
        }
        return signature;
    }

    private void fail(MotorIntentBus bus, long nowNanos, String why) {
        clearRouteDisplay("failed:" + why);
        finishFunctionDuty("failed", why);
        finishMotorIntent(bus, nowNanos);
        goal = null;
        quantizedStanceGoal = null;
        tacticalStepGoal = null;
        disturbanceCompensator.reset();
        state = "failed";
        detail = why;
        routeMove = "";
        diggingBlock = null;
        placingBlock = null;
        placingItem = "";
        lastPlacementUseNanos = 0L;
        clearPlaceUpLanding();
        cancelMotorSkills();
        forwardEngaged = false;
        inventoryAutomation.reset();
    }

    private void cancelMotorSkills() {
        releaseDiffuserRun();
        diffuserJumpStarted = diffuserJumpAirborne = false;
        diffuserJumpLaunch = null;
        diffuserShaftAlignment = null;
        routeDigDown.cancel("route_reset");
        routeDigDownFloor = null;
        routeDigDownBreakObserved = false;
        towerSkill.cancel();
        if (primitiveTower != null) primitiveTower.cancel();
        primitiveTower = null; towerAlignment = null;
        slowBridgeSkill.cancel();
        sprintJumpSkill.cancel();
    }

    private void recordPathPlanAttempt(
        MinecraftClient client,
        String kind,
        BlockPos requestedStart,
        BlockPos requestedGoal,
        boolean allowDigging,
        Set<BlockPos> preservedBlocks,
        MinecraftTerrain terrain,
        VoxelRoutePlanner.Result result,
        boolean includeSteps
    ) {
        if (pathPlanLogger == null) return;
        pathPlanLogger.recordAttempt(
            client.world.getTime(),
            kind,
            new Vec3d(client.player.getX(), client.player.getY(), client.player.getZ()),
            requestedStart,
            client.player.isOnGround(),
            isBodyClear(client, requestedStart),
            isPlacedSupport(client, requestedStart.down()),
            nearbySupports(client, requestedStart),
            requestedGoal,
            allowDigging,
            preservedBlocks.size(),
            terrain.availablePlacementBlocks(),
            result,
            includeSteps
        );
    }

    private void recordPathPlanEvent(MinecraftClient client, String event, String why) {
        if (pathPlanLogger == null) return;
        pathPlanLogger.recordEvent(
            client.world.getTime(),
            event,
            playerFeet(client),
            waypointIndex,
            why
        );
    }

    private static List<BlockPos> nearbySupports(MinecraftClient client, BlockPos requestedStart) {
        List<BlockPos> supports = new ArrayList<>();
        for (int dx = -1; dx <= 1; dx++) {
            for (int dz = -1; dz <= 1; dz++) {
                BlockPos candidate = requestedStart.add(dx, -1, dz);
                if (isPlacedSupport(client, candidate)) supports.add(candidate.toImmutable());
            }
        }
        return List.copyOf(supports);
    }

    private BlockPos firstObstruction(MinecraftClient client, List<BlockPos> blocks) {
        if (diggingBlock != null && blocks.contains(diggingBlock) && hasMiningObstruction(client, diggingBlock)) {
            return diggingBlock;
        }
        BlockPos fallback = null;
        for (BlockPos block : blocks) {
            if (!hasMiningObstruction(client, block)) continue;
            if (fallback == null) fallback = block;
            if (NativeTargeting.findVisibleAimPointFromCurrentEye(client, block, Vec3d.ofCenter(block), null).isPresent()) {
                return block;
            }
        }
        return fallback;
    }

    private static boolean hasMiningObstruction(MinecraftClient client, BlockPos block) {
        BlockState observed = client.world.getBlockState(block);
        // A waterlogged solid still obstructs; pure fluid is not a mining job.
        return !observed.getCollisionShape(client.world, block).isEmpty();
    }

    private BlockPos firstMissingPlacement(MinecraftClient client, List<BlockPos> blocks) {
        for (BlockPos block : blocks) if (!isPlacedSupport(client, block)) return block;
        return null;
    }

    private int straightRunLength() {
        if (waypointIndex <= 0 || waypointIndex >= route.size()) return 0;
        int count = 0;
        int lastDx = 0;
        int lastDz = 0;
        BlockPos previous = route.get(waypointIndex - 1).feet();
        for (int index = waypointIndex; index < route.size(); index++) {
            VoxelRoutePlanner.RouteStep step = route.get(index);
            if (step.move() != VoxelRoutePlanner.Move.WALK || !step.blocksToBreak().isEmpty()) break;
            int dx = step.feet().getX() - previous.getX();
            int dz = step.feet().getZ() - previous.getZ();
            if (count > 0 && (dx != lastDx || dz != lastDz)) break;
            lastDx = dx;
            lastDz = dz;
            previous = step.feet();
            count += Math.max(1, (int) Math.floor(Math.hypot(dx, dz)));
        }
        return count;
    }

    private int straightLookaheadIndex(MinecraftClient client) {
        if (waypointIndex <= 0 || waypointIndex >= route.size()) return waypointIndex;
        VoxelRoutePlanner.RouteStep current = route.get(waypointIndex);
        if (current.motion() != null || current.move() != VoxelRoutePlanner.Move.WALK || !current.blocksToBreak().isEmpty()) {
            return waypointIndex;
        }
        BlockPos previous = route.get(waypointIndex - 1).feet();
        int stepX = current.feet().getX() - previous.getX();
        int stepY = current.feet().getY() - previous.getY();
        int stepZ = current.feet().getZ() - previous.getZ();
        Vec3d currentCenter = Vec3d.ofBottomCenter(current.feet());
        if (crossTrackDistance(
            client.player.getX(),
            client.player.getZ(),
            currentCenter.x,
            currentCenter.z,
            stepX,
            stepZ
        ) > 0.30) {
            return waypointIndex;
        }
        int result = waypointIndex;
        BlockPos last = current.feet();
        for (int index = waypointIndex + 1;
             index < route.size() && index <= waypointIndex + MAX_STRAIGHT_LOOKAHEAD_NODES;
             index++) {
            VoxelRoutePlanner.RouteStep candidate = route.get(index);
            if (candidate.move() != VoxelRoutePlanner.Move.WALK || !candidate.blocksToBreak().isEmpty()) break;
            int dx = candidate.feet().getX() - last.getX();
            int dy = candidate.feet().getY() - last.getY();
            int dz = candidate.feet().getZ() - last.getZ();
            if (dx != stepX || dy != stepY || dz != stepZ) break;
            result = index;
            last = candidate.feet();
        }
        return result;
    }

    private boolean reachedWaypoint(
        MinecraftClient client,
        VoxelRoutePlanner.RouteStep waypoint,
        double horizontal,
        double dy
    ) {
        if (waypoint.motion() != null) {
            if (waypointIndex + 1 < route.size()) {
                var nextMotion = route.get(waypointIndex + 1).motion();
                if (nextMotion != null && nextMotion.launch() != null)
                    return Math.abs(dy) <= .18 && horizontal <= .18 && client.player.isOnGround();
            }
            if (Math.abs(dy) <= .24 && horizontal <= .25 && (client.player.isOnGround()
                || waypoint.move() == VoxelRoutePlanner.Move.SWIM)) return true;
            if (waypoint.move() != VoxelRoutePlanner.Move.WALK || waypointIndex <= 0 || !client.player.isOnGround()) return false;
            var axis = waypoint.position().subtract(route.get(waypointIndex - 1).position()).multiply(1, 0, 1).normalize();
            var fromTarget = client.player.getEntityPos().subtract(waypoint.position()).multiply(1, 0, 1);
            double passed = fromTarget.dotProduct(axis);
            return Math.abs(dy) <= .24 && passed >= 0 && passed <= .45
                && fromTarget.subtract(axis.multiply(passed)).horizontalLength() <= .23;
        }
        if (Math.abs(dy) <= 0.72 && horizontal <= WAYPOINT_RADIUS) return true;
        if (waypointIndex <= 0 || (waypoint.move() != VoxelRoutePlanner.Move.WALK
            && waypoint.move() != VoxelRoutePlanner.Move.DROP)) return false;
        BlockPos previous = route.get(waypointIndex - 1).feet();
        int stepX = waypoint.feet().getX() - previous.getX();
        int stepZ = waypoint.feet().getZ() - previous.getZ();
        if (stepX == 0 && stepZ == 0) return false;
        Vec3d previousCenter = Vec3d.ofBottomCenter(previous);
        Vec3d waypointCenter = Vec3d.ofBottomCenter(waypoint.feet());
        double segmentLengthSquared = stepX * stepX + stepZ * stepZ;
        double along = ((client.player.getX() - previousCenter.x) * stepX
            + (client.player.getZ() - previousCenter.z) * stepZ) / segmentLengthSquared;
        double crossTrack = crossTrackDistance(
            client.player.getX(),
            client.player.getZ(),
            waypointCenter.x,
            waypointCenter.z,
            stepX,
            stepZ
        );
        if (waypoint.move() == VoxelRoutePlanner.Move.DROP) {
            var next = waypointIndex + 1 < route.size() ? route.get(waypointIndex + 1) : null;
            return passedDescendingWaypoint(waypoint, next, client.player.getBlockPos(),
                client.player.getY(), along, crossTrack);
        }
        return Math.abs(dy) <= 0.72 && passedWaypointPlane(along, crossTrack);
    }

    static boolean passedDescendingWaypoint(VoxelRoutePlanner.RouteStep waypoint,
        VoxelRoutePlanner.RouteStep next, BlockPos actualFeet, double actualY, double along, double crossTrack) {
        // Only skip an intermediate, already traversed descent into its unedited continuation.
        // Final stances and terrain-edit nodes keep their own completion contracts.
        return waypoint.move() == VoxelRoutePlanner.Move.DROP && next != null
            && (next.move() == VoxelRoutePlanner.Move.DROP || next.move() == VoxelRoutePlanner.Move.WALK)
            && next.blocksToBreak().isEmpty() && next.blocksToPlace().isEmpty()
            && next.feet().getY() <= waypoint.feet().getY()
            && (actualFeet.equals(waypoint.feet()) || actualFeet.equals(next.feet()))
            && actualY <= waypoint.feet().getY() + 0.2 && actualY >= next.feet().getY() - 0.2
            && passedWaypointPlane(along, crossTrack);
    }

    static boolean passedWaypointPlane(double alongSegment, double crossTrack) {
        return alongSegment >= 1.0 && crossTrack <= 0.45;
    }

    private static boolean longWalk(BlockPos from, BlockPos to) {
        return Math.abs(from.getX() - to.getX()) > 1 || Math.abs(from.getZ() - to.getZ()) > 1;
    }

    private static boolean liveWalkingCorridorClear(MinecraftClient client, BlockPos target) {
        if (Math.abs(client.player.getY() - target.getY()) > 0.2) return false;
        double x = client.player.getX(), z = client.player.getZ();
        double dx = target.getX() + 0.5 - x, dz = target.getZ() + 0.5 - z;
        double fraction = Math.min(1, 4 / Math.max(0.001, Math.hypot(dx, dz)));
        return WalkCorridor.clear(dryWalkingTerrain(client, null), x, z, target.getY(), x + dx * fraction, z + dz * fraction);
    }

    private static boolean fullWalkingSupport(MinecraftClient client, BlockPos p) {
        return client.world.isChunkLoaded(p) && BlockSupportChecks.isSafeSolidSupport(client, p)
            && net.minecraft.block.Block.isShapeFullCube(client.world.getBlockState(p).getCollisionShape(client.world, p));
    }

    private static VoxelRoutePlanner.Terrain dryWalkingTerrain(MinecraftClient client, VoxelRoutePlanner.Terrain policy) {
        return new VoxelRoutePlanner.Terrain() {
            public boolean isPassable(BlockPos p) { return client.world.isChunkLoaded(p) && NativeMotorPlanner.isPassable(client, p); }
            public boolean hasSupport(BlockPos p) { return fullWalkingSupport(client, p); }
            public double breakCost(BlockPos p) { return Double.POSITIVE_INFINITY; }
            public boolean allowsTransition(BlockPos from, BlockPos to, VoxelRoutePlanner.Move move) {
                return policy == null || policy.allowsTransition(from, to, move);
            }
        };
    }

    private static double crossTrackDistance(
        double playerX,
        double playerZ,
        double targetX,
        double targetZ,
        int stepX,
        int stepZ
    ) {
        double length = Math.hypot(stepX, stepZ);
        if (length <= 0.0) return Double.POSITIVE_INFINITY;
        return Math.abs((playerX - targetX) * stepZ - (playerZ - targetZ) * stepX) / length;
    }

    static boolean shouldDriveForward(double yawError, boolean alreadyDriving) {
        double limit = alreadyDriving ? FORWARD_EXIT_YAW_DEGREES : FORWARD_ENTER_YAW_DEGREES;
        return Math.abs(yawError) <= limit;
    }

    static boolean shouldLookPastVerticalWaypoint(
        VoxelRoutePlanner.Move move,
        double horizontalDistance,
        double verticalDistance,
        boolean hasNextWaypoint
    ) {
        if (!hasNextWaypoint || horizontalDistance > 0.35 || Math.abs(verticalDistance) <= 0.20) {
            return false;
        }
        return move == VoxelRoutePlanner.Move.DROP
            || move == VoxelRoutePlanner.Move.STEP_UP
            || move == VoxelRoutePlanner.Move.DIG_UP
            || move == VoxelRoutePlanner.Move.PLACE_UP;
    }

    static boolean shouldSprint(int straightNodesRemaining, double goalDistance) {
        return straightNodesRemaining >= 2 && goalDistance > 1.5;
    }

    static boolean shouldMaintainSwimControls(
        boolean swimWaypoint,
        boolean touchingWater,
        boolean submergedInWater,
        boolean swimming
    ) {
        return swimWaypoint || touchingWater || submergedInWater || swimming;
    }

    static boolean shouldDriveSwimForward(
        double yawError,
        boolean alreadyDriving,
        boolean horizontalCollision
    ) {
        return !horizontalCollision && shouldDriveForward(yawError, alreadyDriving);
    }

    static boolean shouldDescendInWater(
        double verticalDistance,
        boolean touchingWater,
        boolean submergedInWater,
        boolean swimming
    ) {
        return verticalDistance < -0.20 && (touchingWater || submergedInWater || swimming);
    }

    private static double levelPitchCounts(MinecraftClient client) {
        return NativeLookController.pitchCounts(client, -client.player.getPitch());
    }

    private static double swimPitchCounts(MinecraftClient client, double horizontal, double dy) {
        float desiredPitch = (float) -Math.toDegrees(Math.atan2(dy, Math.max(0.05, horizontal)));
        return NativeLookController.pitchCounts(client, desiredPitch - client.player.getPitch());
    }

    private double horizontalDistanceToGoal(MinecraftClient client) {
        return Math.hypot(goal.x - client.player.getX(), goal.z - client.player.getZ());
    }

    private boolean tacticalStepGoalSatisfied(
        MinecraftClient client,
        PlannerPort.TacticalStepGoal tacticalGoal
    ) {
        BlockPos geometricFeet = BlockPos.ofFloored(
            client.player.getX(),
            client.player.getY() + 0.01,
            client.player.getZ()
        );
        return tacticalStepSatisfied(
            geometricFeet,
            tacticalGoal.feet(),
            tacticalContinuationUsable(client, tacticalGoal.continuationCells())
        );
    }

    private boolean tacticalContinuationUsable(MinecraftClient client, List<BlockPos> cells) {
        if (cells.isEmpty()) return true;
        boolean hasMiningObstruction = false;
        for (BlockPos cell : cells) {
            BlockState state = client.world.getBlockState(cell);
            if (state.getCollisionShape(client.world, cell).isEmpty()) continue;
            hasMiningObstruction = true;
            if (NativeTargeting.findVisibleAimPointFromCurrentEye(
                client,
                cell,
                Vec3d.ofCenter(cell),
                null
            ).isPresent()) return true;
        }
        // If the next cells are already open, the continuation is movement
        // rather than mining and the excavation skill can choose its next step.
        return !hasMiningObstruction;
    }

    static boolean tacticalStepSatisfied(
        BlockPos actualFeet,
        BlockPos requestedFeet,
        boolean continuationUsable
    ) {
        return actualFeet.equals(requestedFeet) && continuationUsable;
    }

    private void completeRoute(
        MinecraftClient client,
        MotorIntentBus bus,
        long nowNanos,
        String completionDetail
    ) {
        finishFunctionDuty("succeeded", completionDetail);
        recordPathPlanEvent(client, "route_succeeded", completionDetail);
        finishMotorIntent(bus, nowNanos);
        goal = null;
        quantizedStanceGoal = null;
        tacticalStepGoal = null;
        disturbanceCompensator.reset();
        state = "succeeded";
        detail = completionDetail;
        routeMove = "";
        forwardEngaged = false;
    }

    private void finishMotorIntent(MotorIntentBus bus, long nowNanos) {
        if (motorSource == MotorSource.REPLAY) {
            bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, nowNanos);
        } else {
            bus.release(motorSource);
        }
    }

    private void finishFunctionDuty(String outcome, String reason) {
        if (functionDuty == null) return;
        if (functionDuty == resourceFunctionDuty) functionDuty.restart(functionWorldTick, "route_" + outcome, reason);
        else functionDuty.finish(functionWorldTick, outcome, reason);
    }

    public synchronized BlockPos nextTravelWaypoint() {
        if (goal == null || waypointIndex >= route.size()) return null;
        return route.get(waypointIndex).feet();
    }

    @Override
    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        if (localTraversal) result.addProperty("traversal_policy", LocalTraversalPlanner.ID);
        result.addProperty("implementation", diffuserRoute ? "physics_diffuser_execution" : "native_voxel_astar_v1");
        result.addProperty("scaffold_item", scaffoldMaterials.item());
        result.addProperty("scaffold_allowance_remaining", scaffoldMaterials.remaining());
        result.addProperty("scaffold_scope", scaffoldMaterials.scope());
        result.addProperty("raycast_perception_enabled", raycastPerceptionEnabled);
        result.addProperty("raycast_perception_samples", raycastPerceptionSamples);
        if (latestRaycastPerception != null) {
            result.add("latest_raycast_perception", latestRaycastPerception.deepCopy());
        }
        result.addProperty("state", state);
        if (functionDuty != null) result.addProperty("function_log", functionDuty.path().toString());
        result.addProperty("detail", detail);
        result.addProperty("remaining", remaining);
        result.addProperty("arrival_radius", arrivalRadius);
        result.addProperty("motor_source", motorSource.name());
        result.addProperty("route_nodes", route.size());
        result.addProperty("waypoint_index", waypointIndex);
        result.addProperty("route_move", routeMove);
        result.addProperty("route_cost_profile", primitiveRouteCosts
            ? PrimitivePathPlanner.COST_PROFILE
            : "voxel-v1");
        result.addProperty("destination_filter", routeDestinationFilter.logValue());
        result.addProperty("walking_geometry", anyAngleWalking ? "verified_any_angle" : "grid_route");
        result.addProperty("allow_sprint_jump_transition", allowSprintJumpTransition);
        result.addProperty("allow_water_thrust", allowWaterThrust);
        result.addProperty("disturbance_compensation_active", disturbanceCompensator.active());
        result.addProperty("disturbance_reversal_events", disturbanceCompensator.reversalEvents());
        result.addProperty("expanded_nodes", expanded);
        result.addProperty("planned_breaks", plannedBreaks);
        result.addProperty("completed_breaks", completedBreaks);
        result.addProperty("planned_placements", plannedPlacements);
        result.addProperty("completed_placements", completedPlacements);
        result.addProperty("replans", replans);
        result.addProperty("planning_ms", planningMillis);
        result.addProperty("planning_pending", planningPending);
        result.addProperty("last_planning_reason", lastPlanningReason);
        if (Double.isFinite(routeCost)) {
            result.addProperty("route_cost", routeCost);
        } else {
            result.add("route_cost", com.google.gson.JsonNull.INSTANCE);
        }
        result.add("tower_motor_skill", towerSkill.status());
        result.add("slow_bridge_motor_skill", slowBridgeSkill.status());
        result.add("sprint_jump_motor_skill", sprintJumpSkill.status());
        result.addProperty("inventory_owner", NativeInventoryAutomation.activeOwnerName());
        result.addProperty("inventory_phase", inventoryAutomation.phase());
        result.addProperty("inventory_requested_item", inventoryAutomation.requestedItem());
        result.addProperty("inventory_deferred_item", inventoryAutomation.deferredItem());
        result.addProperty("inventory_cursor_item", inventoryAutomation.cursorItem());
        result.addProperty("inventory_open_pulse_sent", inventoryAutomation.openPulseSent());
        result.addProperty("inventory_close_pulse_sent", inventoryAutomation.closePulseSent());
        result.addProperty("inventory_open_pulses", inventoryAutomation.openPulseCount());
        result.addProperty("inventory_close_pulses", inventoryAutomation.closePulseCount());
        if (diggingBlock != null) result.add("digging_block", coordinate(diggingBlock));
        if (placingBlock != null) {
            result.add("placing_block", coordinate(placingBlock));
            result.addProperty("placing_item", placingItem);
        }
        if (placeUpLandingSupport != null) {
            result.add("place_up_landing_support", coordinate(placeUpLandingSupport));
            result.addProperty("waiting_for_place_up_landing", true);
        } else {
            result.addProperty("waiting_for_place_up_landing", false);
        }
        if (goal != null) {
            JsonObject goalJson = new JsonObject();
            goalJson.addProperty("x", goal.x);
            goalJson.addProperty("y", goal.y);
            goalJson.addProperty("z", goal.z);
            result.add("goal", goalJson);
        }
        if (quantizedStanceGoal != null) {
            result.add("quantized_feet_goal", coordinate(quantizedStanceGoal.feet()));
            result.add("required_support", coordinate(quantizedStanceGoal.requiredSupport()));
            result.addProperty("quantized_stance", true);
            result.addProperty(
                "replaying_recorded_sneak_on_final_approach",
                quantizedStanceGoal.replayRecordedSneakOnFinalApproach()
            );
        } else {
            result.addProperty("quantized_stance", false);
        }
        if (tacticalStepGoal != null) {
            result.add("tactical_feet_goal", coordinate(tacticalStepGoal.feet()));
            result.addProperty(
                "tactical_continuation_cells",
                tacticalStepGoal.continuationCells().size()
            );
            result.addProperty("goal_completion", "feet_cell_and_continuation");
        } else {
            result.addProperty("goal_completion", "precise_or_stance");
        }
        if (!route.isEmpty()) {
            JsonArray preview = new JsonArray();
            for (int index = waypointIndex; index < Math.min(route.size(), waypointIndex + 8); index++) {
                VoxelRoutePlanner.RouteStep step = route.get(index);
                JsonObject item = coordinate(step.feet());
                item.addProperty("move", step.move().name().toLowerCase());
                item.addProperty("breaks", step.blocksToBreak().size());
                item.addProperty("placements", step.blocksToPlace().size());
                preview.add(item);
            }
            result.add("route_preview", preview);
        }
        return result;
    }

    public static BlockPos playerFeet(MinecraftClient client) {
        BlockPos geometricFeet = BlockPos.ofFloored(
            client.player.getX(),
            client.player.getY() + 0.01,
            client.player.getZ()
        );
        return plannerStartFor(
            geometricFeet,
            client.player.isOnGround(),
            client.player.supportingBlockPos
        );
    }

    /**
     * Preserve the player's exact Y-derived feet level while assigning the
     * planner's discrete X/Z column to the collision block Minecraft recorded
     * as supporting the player. This matters at an edge: the center point may
     * floor into an air column even though a neighboring block supports a thin
     * part of the player's bounding box.
     */
    static BlockPos plannerStartFor(
        BlockPos geometricFeet,
        boolean onGround,
        Optional<BlockPos> supportingBlock
    ) {
        if (!onGround || supportingBlock.isEmpty()) return geometricFeet.toImmutable();
        BlockPos support = supportingBlock.get();
        return new BlockPos(support.getX(), geometricFeet.getY(), support.getZ());
    }

    private static boolean isBodyClear(MinecraftClient client, BlockPos feet) {
        return isPassable(client, feet) && isPassable(client, feet.up());
    }

    private static boolean isWaypointClear(
        MinecraftClient client,
        VoxelRoutePlanner.RouteStep waypoint
    ) {
        if (waypoint.motion() != null && waypoint.move() != VoxelRoutePlanner.Move.SWIM)
            return client.world.isSpaceEmpty(client.player, client.player.getBoundingBox()
                .offset(waypoint.position().subtract(client.player.getEntityPos())).contract(1e-6));
        if (waypoint.move() != VoxelRoutePlanner.Move.SWIM) return isBodyClear(client, waypoint.feet());
        BlockPos feet = waypoint.feet();
        return client.world.getFluidState(feet).isIn(FluidTags.WATER)
            && isOpenForSwimming(client, feet);
    }

    private static boolean isOpenForSwimming(MinecraftClient client, BlockPos pos) {
        BlockState state = client.world.getBlockState(pos);
        return state.getCollisionShape(client.world, pos).isEmpty()
            && !HAZARDS.contains(blockId(state));
    }

    private static boolean isPassable(MinecraftClient client, BlockPos pos) {
        BlockState state = client.world.getBlockState(pos);
        return state.getFluidState().isEmpty()
            && !HAZARDS.contains(blockId(state))
            && state.getCollisionShape(client.world, pos).isEmpty();
    }

    private static boolean isPlacedSupport(MinecraftClient client, BlockPos pos) {
        return BlockSupportChecks.isSafeSolidSupport(client, pos);
    }

    private static PlacementFace placementFace(MinecraftClient client, BlockPos target) {
        for (Direction fromTarget : List.of(
            Direction.DOWN,
            Direction.NORTH,
            Direction.SOUTH,
            Direction.WEST,
            Direction.EAST,
            Direction.UP
        )) {
            BlockPos clicked = target.offset(fromTarget);
            if (!isPlacedSupport(client, clicked)) continue;
            return new PlacementFace(clicked.toImmutable(), fromTarget.getOpposite());
        }
        return null;
    }

    private static String blockId(BlockState state) {
        return Registries.BLOCK.getId(state.getBlock()).getPath();
    }

    private static Set<BlockPos> immutablePositions(Set<BlockPos> positions) {
        if (positions == null || positions.isEmpty()) return Set.of();
        return positions.stream()
            .map(BlockPos::toImmutable)
            .collect(java.util.stream.Collectors.toUnmodifiableSet());
    }

    private static JsonObject coordinate(BlockPos pos) {
        JsonObject result = new JsonObject();
        result.addProperty("x", pos.getX());
        result.addProperty("y", pos.getY());
        result.addProperty("z", pos.getZ());
        return result;
    }

    private record PlacementFace(BlockPos clicked, Direction face) {
    }

    private final class MinecraftTerrain implements VoxelRoutePlanner.Terrain {
        private final MinecraftClient client;
        private final boolean allowDigging;
        private final boolean allowSwimming;
        private final boolean allowSprintJump;
        private final Set<BlockPos> preservedBlocks;
        private final boolean allowPlacement;
        private final boolean primitiveCostProfile;
        private final int placementBlocks;
        private final ScaffoldPolicy.Material material;
        private final java.util.Map<BlockPos, Boolean> heatCache = new java.util.HashMap<>();

        private MinecraftTerrain(
            MinecraftClient client,
            boolean allowDigging,
            boolean allowSwimming,
            boolean allowSprintJump,
            Set<BlockPos> preservedBlocks
        ) {
            this(client, allowDigging, allowSwimming, allowSprintJump, preservedBlocks, true);
        }

        private MinecraftTerrain(
            MinecraftClient client,
            boolean allowDigging,
            boolean allowSwimming,
            boolean allowSprintJump,
            Set<BlockPos> preservedBlocks,
            boolean allowPlacement
        ) {
            this(client, allowDigging, allowSwimming, allowSprintJump,
                preservedBlocks, allowPlacement, false);
        }

        private MinecraftTerrain(
            MinecraftClient client,
            boolean allowDigging,
            boolean allowSwimming,
            boolean allowSprintJump,
            Set<BlockPos> preservedBlocks,
            boolean allowPlacement,
            boolean primitiveCostProfile
        ) {
            this.client = client;
            this.allowDigging = allowDigging;
            this.allowSwimming = allowSwimming;
            this.allowSprintJump = allowSprintJump;
            if (resourceProtectedBlocks.isEmpty()) this.preservedBlocks = preservedBlocks;
            else {
                var combined = new java.util.HashSet<>(preservedBlocks);
                combined.addAll(resourceProtectedBlocks);
                this.preservedBlocks = Set.copyOf(combined);
            }
            this.allowPlacement = allowPlacement;
            this.primitiveCostProfile = primitiveCostProfile;
            this.material = allowPlacement ? scaffoldMaterials.selectForRoute(client) : null;
            this.placementBlocks = material == null ? 0 : material.count();
        }

        @Override
        public boolean isPassable(BlockPos pos) {
            return NativeMotorPlanner.isPassable(client, pos);
        }

        @Override
        public boolean allowsTransition(BlockPos from, BlockPos to, VoxelRoutePlanner.Move move) {
            if (primitiveCostProfile
                && (move == VoxelRoutePlanner.Move.SWIM
                    || move == VoxelRoutePlanner.Move.SPRINT_JUMP)) {
                return false;
            }
            var edge = new TransitionFailureMemory.Edge(from, to, move);
            if (!transitionFailures.contains(edge)) return true;
            return transitionFailures.allows(edge,
                transitionSignature(client, from, to), System.nanoTime());
        }

        @Override
        public boolean hasSupport(BlockPos pos) {
            return BlockSupportChecks.isSafeSolidSupport(client, pos);
        }

        @Override
        public boolean isSwimmable(BlockPos pos) {
            if (!allowSwimming) return false;
            BlockState state = client.world.getBlockState(pos);
            return state.getFluidState().isIn(FluidTags.WATER)
                && state.getCollisionShape(client.world, pos).isEmpty()
                && !HAZARDS.contains(blockId(state));
        }

        @Override
        public boolean isForbiddenSubmerged(BlockPos feet) {
            return false;
        }

        @Override
        public boolean allowSprintJump() {
            return allowSprintJump;
        }

        @Override
        public double transitionCost(
            BlockPos from,
            BlockPos to,
            VoxelRoutePlanner.Move move,
            List<BlockPos> blocksToBreak,
            List<BlockPos> blocksToPlace,
            double defaultCost
        ) {
            if (!primitiveCostProfile) return defaultCost;
            long tenths = PrimitivePathPlanner.transitionCostTenths(
                from, to, move, blocksToBreak, blocksToPlace);
            return tenths < 0 ? Double.POSITIVE_INFINITY : tenths / 10.0;
        }

        @Override
        public double routeHeuristic(BlockPos from, List<BlockPos> goals) {
            return primitiveCostProfile
                ? PrimitivePathPlanner.horizontalRunHeuristic(from, goals)
                : VoxelRoutePlanner.Terrain.super.routeHeuristic(from, goals);
        }

        @Override
        public String routeCostProfile() {
            return primitiveCostProfile ? PrimitivePathPlanner.COST_PROFILE : "voxel-v1";
        }

        @Override
        public int availablePlacementBlocks() {
            return placementBlocks;
        }

        @Override
        public double placementCost(BlockPos pos) {
            return placementCost(pos, hasSupport(pos.down()));
        }

        @Override
        public double placementCost(BlockPos pos, boolean supportedBelow) {
            if (availablePlacementBlocks() <= 0 || preservedBlocks.contains(pos)) {
                return Double.POSITIVE_INFINITY;
            }
            BlockState state = client.world.getBlockState(pos);
            if (!state.isAir() || client.world.getBlockEntity(pos) != null) {
                return Double.POSITIVE_INFINITY;
            }
            boolean heat = heatCache.computeIfAbsent(pos.toImmutable(), p -> RouteEquipment.nearHeat(client, p));
            double materialCost = material == null ? Double.POSITIVE_INFINITY
                : ScaffoldPolicy.score(
                    material,
                    scaffoldMaterials.requirement(),
                    supportedBelow,
                    heat
                );
            return Double.isFinite(materialCost) ? 0.65 + materialCost : Double.POSITIVE_INFINITY;
        }

        @Override
        public double breakCost(BlockPos pos) {
            if (isPassable(pos)) return 0.0;
            if (!allowDigging) return Double.POSITIVE_INFINITY;
            if (preservedBlocks.contains(pos)) return Double.POSITIVE_INFINITY;
            BlockState state = client.world.getBlockState(pos);
            String path = blockId(state);
            if (!state.getFluidState().isEmpty()
                || HAZARDS.contains(path)
                || PROTECTED_BLOCKS.contains(path)
                || client.world.getBlockEntity(pos) != null) {
                return Double.POSITIVE_INFINITY;
            }
            float hardness = state.getHardness(client.world, pos);
            if (hardness < 0.0F) return Double.POSITIVE_INFINITY;
            boolean natural = state.isIn(BlockTags.PICKAXE_MINEABLE)
                || state.isIn(BlockTags.SHOVEL_MINEABLE)
                || state.isIn(BlockTags.AXE_MINEABLE)
                || state.isIn(BlockTags.LOGS)
                || state.isIn(BlockTags.LEAVES);
            if (!natural) return Double.POSITIVE_INFINITY;
            String tool = RouteEquipment.bestToolItem(client, state);
            if (state.isToolRequired() && tool.isBlank()) return Double.POSITIVE_INFINITY;
            float speed = 1.0F;
            if (!tool.isBlank()) {
                for (int slot = 0; slot < 36; slot++) {
                    ItemStack stack = client.player.getInventory().getStack(slot);
                    if (!stack.isEmpty() && Registries.ITEM.getId(stack.getItem()).getPath().equals(tool)) {
                        speed = Math.max(speed, stack.getMiningSpeedMultiplier(state));
                    }
                }
            }
            return 4.0 + Math.max(0.0, hardness) * 5.0 / Math.max(1.0, speed)
                +(constructionRequirements==null ? 0 : constructionRequirements.restorationCost(pos));
        }

        @Override
        public int maxDropDistance() {
            // Vanilla starts applying damage beyond three blocks. Permit at
            // most four additional blocks (two hearts), and keep three hearts
            // in reserve. At low health this automatically falls back to the
            // zero-damage route policy.
            int healthPoints = Math.max(0, (int) Math.floor(client.player.getHealth()));
            int affordableDamage = Math.min(4, Math.max(0, healthPoints - 6));
            return VoxelRoutePlanner.MAX_SAFE_DROP + affordableDamage;
        }
    }
}
