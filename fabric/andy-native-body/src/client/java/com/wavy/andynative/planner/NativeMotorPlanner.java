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
import com.wavy.andynative.task.NativeTargeting;
import java.time.Duration;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import net.minecraft.block.BlockState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.BlockItem;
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
    private static final List<String> SCAFFOLD_BLOCK_PRIORITY = List.of(
        "dirt", "cobblestone", "cobbled_deepslate", "netherrack", "stone",
        "granite", "diorite", "andesite", "deepslate",
        "oak_planks", "spruce_planks", "birch_planks", "jungle_planks",
        "acacia_planks", "dark_oak_planks", "mangrove_planks", "cherry_planks",
        "pale_oak_planks", "crimson_planks", "warped_planks", "bamboo_planks"
    );

    private final NativeInventoryAutomation inventoryAutomation = new NativeInventoryAutomation("route_planner");
    private final TowerBlockSkillFollower towerSkill;
    private final SlowBridgeSkillFollower slowBridgeSkill = new SlowBridgeSkillFollower();
    private final SprintJumpSkillFollower sprintJumpSkill = new SprintJumpSkillFollower();
    private final PathPlanLogger pathPlanLogger;
    private Vec3d goal;
    private List<VoxelRoutePlanner.RouteStep> route = List.of();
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
    private BlockPos placingBlock;
    private String placingItem = "";
    private long lastPlacementUseNanos;
    private boolean forwardEngaged;
    private boolean allowRouteDigging = true;
    private boolean allowRouteSprintJump = true;
    private Set<BlockPos> preservedRouteBlocks = Set.of();
    private QuantizedStanceGoal quantizedStanceGoal;
    private boolean raycastPerceptionEnabled = true;
    private long raycastPerceptionSamples;
    private JsonObject latestRaycastPerception;

    public NativeMotorPlanner() {
        this(null, null);
    }

    public NativeMotorPlanner(Path motorSkillMemoryPath) {
        this(motorSkillMemoryPath, null);
    }

    public NativeMotorPlanner(Path motorSkillMemoryPath, PathPlanLogger pathPlanLogger) {
        towerSkill = new TowerBlockSkillFollower(new TowerTimingMemory(motorSkillMemoryPath));
        this.pathPlanLogger = pathPlanLogger;
    }

    @Override
    public synchronized void goTo(Vec3d nextGoal, MotorSource source, double requestedArrivalRadius) {
        quantizedStanceGoal = null;
        allowRouteSprintJump = true;
        beginRoute(nextGoal, source, requestedArrivalRadius, true, Set.of());
    }

    @Override
    public synchronized void goToWithoutSprintJump(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius
    ) {
        quantizedStanceGoal = null;
        allowRouteSprintJump = false;
        beginRoute(nextGoal, source, requestedArrivalRadius, true, Set.of());
    }

    @Override
    public synchronized void goToStance(QuantizedStanceGoal nextGoal, MotorSource source) {
        quantizedStanceGoal = nextGoal;
        allowRouteSprintJump = !nextGoal.forbidSprintJump();
        beginRoute(nextGoal.navigationPoint(), source, nextGoal.arrivalRadius(), true, Set.of());
    }

    @Override
    public synchronized void goToStanceWithoutDigging(QuantizedStanceGoal nextGoal, MotorSource source) {
        quantizedStanceGoal = nextGoal;
        allowRouteSprintJump = !nextGoal.forbidSprintJump();
        beginRoute(nextGoal.navigationPoint(), source, nextGoal.arrivalRadius(), false, Set.of());
    }

    @Override
    public synchronized void goToPreserving(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius,
        Set<BlockPos> preservedBlocks
    ) {
        quantizedStanceGoal = null;
        allowRouteSprintJump = true;
        beginRoute(nextGoal, source, requestedArrivalRadius, true, preservedBlocks);
    }

    @Override
    public synchronized void goToWithoutDigging(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius
    ) {
        quantizedStanceGoal = null;
        allowRouteSprintJump = true;
        beginRoute(nextGoal, source, requestedArrivalRadius, false, Set.of());
    }

    private void beginRoute(
        Vec3d nextGoal,
        MotorSource source,
        double requestedArrivalRadius,
        boolean allowDigging,
        Set<BlockPos> preservedBlocks
    ) {
        goal = nextGoal;
        motorSource = source;
        allowRouteDigging = allowDigging;
        preservedRouteBlocks = immutablePositions(preservedBlocks);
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
        cancelMotorSkills();
        forwardEngaged = false;
        inventoryAutomation.reset();
        state = "planning";
        detail = "route_requested";
    }

    @Override
    public synchronized void cancel(String reason) {
        goal = null;
        quantizedStanceGoal = null;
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
        if ("planning".equals(state)) {
            plan(client, bus, nowNanos);
            return;
        }
        if ("settling".equals(state)) {
            settle(client, bus, nowNanos);
            return;
        }
        if ("running".equals(state)) navigate(client, bus, nowNanos);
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

    private Optional<BlockPos> findReachableGoal(
        MinecraftClient client,
        List<BlockPos> candidateGoals,
        boolean allowDigging,
        Set<BlockPos> preservedBlocks
    ) {
        if (client.player == null || client.world == null || candidateGoals == null || candidateGoals.isEmpty()) {
            return Optional.empty();
        }
        List<BlockPos> goals = candidateGoals.stream()
            .filter(candidate -> candidate != null)
            .map(BlockPos::toImmutable)
            .distinct()
            .toList();
        if (goals.isEmpty()) return Optional.empty();

        MinecraftTerrain terrain = new MinecraftTerrain(client, allowDigging, true, true, preservedBlocks);
        BlockPos requestedStart = playerFeet(client);
        VoxelRoutePlanner.Result result = VoxelRoutePlanner.findRouteToAny(
            terrain,
            requestedStart,
            goals
        );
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
        VoxelRoutePlanner.Result result = VoxelRoutePlanner.findRoute(
            terrain,
            requestedStart,
            requestedGoal
        );
        recordPathPlanAttempt(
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
            client,
            allowRouteDigging,
            true,
            allowRouteSprintJump,
            preservedRouteBlocks
        );
        BlockPos requestedStart = playerFeet(client);
        BlockPos requestedGoal = quantizedStanceGoal == null
            ? BlockPos.ofFloored(goal)
            : quantizedStanceGoal.feet();
        VoxelRoutePlanner.Result result = VoxelRoutePlanner.findRoute(
            terrain,
            requestedStart,
            requestedGoal
        );
        planningMillis = Math.max(0L, (System.nanoTime() - started) / 1_000_000L);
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
        route = result.steps();
        waypointIndex = Math.min(1, route.size());
        plannedBreaks = route.stream().mapToInt(step -> step.blocksToBreak().size()).sum();
        plannedPlacements = route.stream().mapToInt(step -> step.blocksToPlace().size()).sum();
        completedBreaks = 0;
        completedPlacements = 0;
        bestWaypointDistance = Double.POSITIVE_INFINITY;
        lastProgressNanos = nowNanos;
        detail = "route_found";
        state = route.size() <= 1 ? "settling" : "running";
    }

    private void navigate(MinecraftClient client, MotorIntentBus bus, long nowNanos) {
        if (waypointIndex >= route.size()) {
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
                state = "settling";
                detail = "route_complete_settling";
                settle(client, bus, nowNanos);
                return;
            }
            waypoint = route.get(waypointIndex);
            routeMove = waypoint.move().name().toLowerCase();

            if (waypoint.move() == VoxelRoutePlanner.Move.SLOW_BRIDGE) {
                forwardEngaged = false;
                executeSlowBridge(client, bus, waypoint, nowNanos);
                return;
            }
            if (waypoint.move() == VoxelRoutePlanner.Move.SPRINT_JUMP) {
                forwardEngaged = false;
                executeSprintJump(client, bus, waypoint, nowNanos);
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
                placingBlock = null;
                placingItem = "";
                lastPlacementUseNanos = 0L;
                inventoryAutomation.reset();
                lastProgressNanos = nowNanos;
            }
            if (placement != null) {
                forwardEngaged = false;
                placeSupport(client, bus, placement, waypoint.move(), nowNanos);
                return;
            }
            BlockPos obstruction = firstObstruction(client, waypoint.blocksToBreak());
            if (obstruction != null) {
                forwardEngaged = false;
                dig(client, bus, obstruction, nowNanos);
                return;
            }
            if (!isWaypointClear(client, waypoint)) {
                forwardEngaged = false;
                replanOrFail(client, bus, nowNanos, "route_changed_before_waypoint");
                return;
            }
            if (waypoint.move() == VoxelRoutePlanner.Move.SWIM
                && client.player.horizontalCollision
                && nowNanos - lastProgressNanos >= SWIM_COLLISION_REPLAN_NANOS) {
                forwardEngaged = false;
                replanOrFail(client, bus, nowNanos, "swim_corridor_collision");
                return;
            }

            Vec3d waypointCenter = Vec3d.ofBottomCenter(waypoint.feet());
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
        Vec3d steeringCenter = Vec3d.ofBottomCenter(steeringWaypoint.feet());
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
        boolean sprint = forwardEngaged
            && (maintainSwimControls
                || (waypoint.move() == VoxelRoutePlanner.Move.WALK
                    && shouldSprint(straightRunLength(), remaining)));
        // Sneak is the downward swim control only after water contact. Holding
        // it while approaching a lower water waypoint would invoke vanilla's
        // ledge guard and prevent the planned water-entry step itself.
        boolean descend = shouldDescendInWater(
            dy,
            client.player.isTouchingWater(),
            client.player.isSubmergedInWater(),
            client.player.isSwimming()
        );
        detail = "following_route";
        bus.submit(motorSource, new MotorSnapshot(
            forwardEngaged, false, false, false, jump, sprint, descend, false, false,
            -1, rawDx, rawDy
        ), nowNanos);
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
            placingItem = bestPlacementItem(client);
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
            NativeInventoryAutomation.Outcome outcome = inventoryAutomation.ensureHotbar(client, item);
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
        cancelMotorSkills();
        inventoryAutomation.reset();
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

    private void dig(MinecraftClient client, MotorIntentBus bus, BlockPos block, long nowNanos) {
        if (!block.equals(diggingBlock)) {
            diggingBlock = block.toImmutable();
            inventoryAutomation.reset();
            lastProgressNanos = nowNanos;
        }
        if (nowNanos - lastProgressNanos > STUCK_TIMEOUT_NANOS * 4) {
            replanOrFail(client, bus, nowNanos, "dig_progress_timeout");
            return;
        }
        BlockState targetState = client.world.getBlockState(block);
        if (isPassable(client, block)) {
            completedBreaks++;
            diggingBlock = null;
            inventoryAutomation.reset();
            lastProgressNanos = nowNanos;
            return;
        }
        String tool = bestToolItem(client, targetState);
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
        NativeLookController.Aim aim = NativeLookController.aimAt(client, Vec3d.ofCenter(block));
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
            placingItem = bestPlacementItem(client);
            inventoryAutomation.reset();
            lastPlacementUseNanos = 0L;
            lastProgressNanos = nowNanos;
            cancelMotorSkills();
            if (move == VoxelRoutePlanner.Move.PLACE_UP) {
                towerSkill.begin(block, client.player.getY());
            }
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
        String item = placingItem;
        if (item.isBlank()) {
            replanOrFail(client, bus, nowNanos, "placement_material_unavailable");
            return;
        }
        NativeInventoryAutomation.Outcome outcome = inventoryAutomation.ensureHotbar(client, item);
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
        NativeLookController.Aim aim = NativeLookController.aimAt(client, aimPoint);
        boolean raycastMatches = client.crosshairTarget instanceof BlockHitResult hit
            && hit.getBlockPos().equals(face.clicked())
            && hit.getSide() == face.face();
        boolean tower = move == VoxelRoutePlanner.Move.PLACE_UP;
        boolean playerClear = !client.player.getBoundingBox().intersects(new Box(block));
        boolean ready = aim.aligned(3.0) && raycastMatches && (!tower || playerClear);
        if (tower) {
            TowerBlockSkillFollower.Decision decision = towerSkill.tick(
                new TowerBlockSkillFollower.Observation(
                    false,
                    client.player.isOnGround(),
                    client.player.getY(),
                    client.player.getVelocity().y,
                    playerClear,
                    aim.aligned(3.0) && raycastMatches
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
        // A* owns the discrete feet node. For symbolic interaction stances the
        // same contract also owns support identity and the continuous target;
        // a radius match alone must never complete a different support column.
        boolean discreteStanceSatisfied = quantizedStanceGoal == null
            || quantizedStanceGoal.hasRequiredDiscreteStance(client);
        boolean stanceSatisfied = quantizedStanceGoal == null
            ? remaining <= arrivalRadius
            : quantizedStanceGoal.isSatisfied(client);
        if (!stanceSatisfied) {
            double progressMetric = remaining + (discreteStanceSatisfied ? 0.0 : 1.0);
            if (progressMetric + 0.01 < bestWaypointDistance) {
                bestWaypointDistance = progressMetric;
                lastProgressNanos = nowNanos;
            } else if (nowNanos - lastProgressNanos > STUCK_TIMEOUT_NANOS) {
                replanOrFail(client, bus, nowNanos, "fine_approach_progress_timeout");
                return;
            }
            double dx = goal.x - client.player.getX();
            double dz = goal.z - client.player.getZ();
            float desiredYaw = (float) Math.toDegrees(Math.atan2(-dx, dz));
            float yawError = (float) NativeLookController.shortestYawError(desiredYaw, client.player.getYaw());
            double rawDx = NativeLookController.yawCounts(client, yawError);
            forwardEngaged = shouldDriveForward(yawError, forwardEngaged);
            settledTicks = 0;
            detail = "fine_approach_to_goal";
            bus.submit(motorSource, new MotorSnapshot(
                forwardEngaged, false, false, false, false, false, false, false, false,
                -1, rawDx, levelPitchCounts(client)
            ), nowNanos);
            return;
        }
        forwardEngaged = false;
        bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
        double speed = Math.hypot(client.player.getVelocity().x, client.player.getVelocity().z);
        settledTicks = speed <= SETTLED_HORIZONTAL_SPEED ? settledTicks + 1 : 0;
        detail = "settling_at_goal";
        if (settledTicks >= SETTLED_TICKS_REQUIRED) {
            recordPathPlanEvent(client, "route_succeeded", "arrived_and_settled");
            finishMotorIntent(bus, nowNanos);
            goal = null;
            state = "succeeded";
            detail = "arrived_and_settled";
            routeMove = "";
        }
    }

    private void replanOrFail(MinecraftClient client, MotorIntentBus bus, long nowNanos, String why) {
        if (replans >= MAX_REPLANS) {
            recordPathPlanEvent(client, "route_failed", "replan_limit:" + why);
            fail(bus, nowNanos, "replan_limit:" + why);
            return;
        }
        recordPathPlanEvent(client, "replan", why);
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
        cancelMotorSkills();
        forwardEngaged = false;
        state = "planning";
        detail = "replanning:" + why;
        bus.submit(motorSource, MotorSnapshot.NEUTRAL, nowNanos);
    }

    private void fail(MotorIntentBus bus, long nowNanos, String why) {
        finishMotorIntent(bus, nowNanos);
        goal = null;
        quantizedStanceGoal = null;
        state = "failed";
        detail = why;
        routeMove = "";
        diggingBlock = null;
        placingBlock = null;
        placingItem = "";
        lastPlacementUseNanos = 0L;
        cancelMotorSkills();
        forwardEngaged = false;
        inventoryAutomation.reset();
    }

    private void cancelMotorSkills() {
        towerSkill.cancel();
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
        for (BlockPos block : blocks) if (!isPassable(client, block)) return block;
        return null;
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
            count++;
        }
        return count;
    }

    private int straightLookaheadIndex(MinecraftClient client) {
        if (waypointIndex <= 0 || waypointIndex >= route.size()) return waypointIndex;
        VoxelRoutePlanner.RouteStep current = route.get(waypointIndex);
        if (current.move() != VoxelRoutePlanner.Move.WALK || !current.blocksToBreak().isEmpty()) {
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
        if (Math.abs(dy) > 0.72) return false;
        if (horizontal <= WAYPOINT_RADIUS) return true;
        if (waypointIndex <= 0 || waypoint.move() != VoxelRoutePlanner.Move.WALK) return false;
        BlockPos previous = route.get(waypointIndex - 1).feet();
        int stepX = waypoint.feet().getX() - previous.getX();
        int stepZ = waypoint.feet().getZ() - previous.getZ();
        if (stepX == 0 && stepZ == 0) return false;
        if (Math.abs(stepX) > 1 || Math.abs(stepZ) > 1) return false;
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
        return passedWaypointPlane(along, crossTrack);
    }

    static boolean passedWaypointPlane(double alongSegment, double crossTrack) {
        return alongSegment >= 1.0 && crossTrack <= 0.45;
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

    private void finishMotorIntent(MotorIntentBus bus, long nowNanos) {
        if (motorSource == MotorSource.REPLAY) {
            bus.submit(MotorSource.REPLAY, MotorSnapshot.NEUTRAL, nowNanos);
        } else {
            bus.release(motorSource);
        }
    }

    @Override
    public synchronized JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("implementation", "native_voxel_astar_v1");
        result.addProperty("raycast_perception_enabled", raycastPerceptionEnabled);
        result.addProperty("raycast_perception_samples", raycastPerceptionSamples);
        if (latestRaycastPerception != null) {
            result.add("latest_raycast_perception", latestRaycastPerception.deepCopy());
        }
        result.addProperty("state", state);
        result.addProperty("detail", detail);
        result.addProperty("remaining", remaining);
        result.addProperty("arrival_radius", arrivalRadius);
        result.addProperty("motor_source", motorSource.name());
        result.addProperty("route_nodes", route.size());
        result.addProperty("waypoint_index", waypointIndex);
        result.addProperty("route_move", routeMove);
        result.addProperty("expanded_nodes", expanded);
        result.addProperty("planned_breaks", plannedBreaks);
        result.addProperty("completed_breaks", completedBreaks);
        result.addProperty("planned_placements", plannedPlacements);
        result.addProperty("completed_placements", completedPlacements);
        result.addProperty("replans", replans);
        result.addProperty("planning_ms", planningMillis);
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
        } else {
            result.addProperty("quantized_stance", false);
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

    private static BlockPos playerFeet(MinecraftClient client) {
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
        BlockState state = client.world.getBlockState(pos);
        return state.getFluidState().isEmpty()
            && !HAZARDS.contains(blockId(state))
            && !state.getCollisionShape(client.world, pos).isEmpty();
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

    private static String bestPlacementItem(MinecraftClient client) {
        for (String preferred : SCAFFOLD_BLOCK_PRIORITY) {
            for (int slot = 0; slot < 36; slot++) {
                ItemStack stack = client.player.getInventory().getStack(slot);
                if (stack.isEmpty() || !(stack.getItem() instanceof BlockItem)) continue;
                if (Registries.ITEM.getId(stack.getItem()).getPath().equals(preferred)) return preferred;
            }
        }
        return "";
    }

    private static int availablePlacementBlockCount(MinecraftClient client) {
        int count = 0;
        for (int slot = 0; slot < 36; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty() || !(stack.getItem() instanceof BlockItem)) continue;
            if (SCAFFOLD_BLOCK_PRIORITY.contains(Registries.ITEM.getId(stack.getItem()).getPath())) {
                count += stack.getCount();
            }
        }
        return count;
    }

    private static String bestToolItem(MinecraftClient client, BlockState state) {
        float bestSpeed = 1.0F;
        String best = "";
        for (int slot = 0; slot < 36; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty()) continue;
            if (state.isToolRequired() && !stack.isSuitableFor(state)) continue;
            float speed = stack.getMiningSpeedMultiplier(state);
            if (speed > bestSpeed) {
                bestSpeed = speed;
                best = Registries.ITEM.getId(stack.getItem()).getPath();
            }
        }
        return best;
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

    private static final class MinecraftTerrain implements VoxelRoutePlanner.Terrain {
        private final MinecraftClient client;
        private final boolean allowDigging;
        private final boolean allowSwimming;
        private final boolean allowSprintJump;
        private final Set<BlockPos> preservedBlocks;
        private final int placementBlocks;

        private MinecraftTerrain(
            MinecraftClient client,
            boolean allowDigging,
            boolean allowSwimming,
            boolean allowSprintJump,
            Set<BlockPos> preservedBlocks
        ) {
            this.client = client;
            this.allowDigging = allowDigging;
            this.allowSwimming = allowSwimming;
            this.allowSprintJump = allowSprintJump;
            this.preservedBlocks = preservedBlocks;
            this.placementBlocks = availablePlacementBlockCount(client);
        }

        @Override
        public boolean isPassable(BlockPos pos) {
            return NativeMotorPlanner.isPassable(client, pos);
        }

        @Override
        public boolean hasSupport(BlockPos pos) {
            BlockState state = client.world.getBlockState(pos);
            return state.getFluidState().isEmpty()
                && !HAZARDS.contains(blockId(state))
                && !state.getCollisionShape(client.world, pos).isEmpty();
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
        public int availablePlacementBlocks() {
            return placementBlocks;
        }

        @Override
        public double placementCost(BlockPos pos) {
            if (availablePlacementBlocks() <= 0 || preservedBlocks.contains(pos)) {
                return Double.POSITIVE_INFINITY;
            }
            BlockState state = client.world.getBlockState(pos);
            if (!state.isAir() || client.world.getBlockEntity(pos) != null) {
                return Double.POSITIVE_INFINITY;
            }
            return 0.65;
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
            String tool = bestToolItem(client, state);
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
            return 4.0 + Math.max(0.0, hardness) * 5.0 / Math.max(1.0, speed);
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
