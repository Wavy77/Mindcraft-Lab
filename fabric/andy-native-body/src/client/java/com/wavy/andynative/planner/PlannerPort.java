package com.wavy.andynative.planner;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

public interface PlannerPort {
    /** Item pickup routes use the ordinary A* planner, including through concept decorators. */
    default PlannerPort forDropPickup() { return this; }
    /** The chain and its route planner share one set of future world requirements. */
    default void setConstructionRequirements(ConstructionRequirements requirements) {}
    /** Caller supplies a final stance; this planner owns the route's macro decomposition. */
    default boolean prefersDirectStanceTravel() { return false; }
    default boolean prefersSurfaceWaterAccess() { return false; }
    default boolean beginSurfaceWaterSearch() { return false; }
    /** Follow the estimator's first usable approach instead of pricing every alternative patch. */
    default boolean prefersEstimatedApproachOrder() { return false; }
    /** Scope route observation/logging to a resource approach spanning multiple navigation stages. */
    default String beginResourceApproachDuty(String name, BlockPos target, java.util.function.Consumer<JsonObject> observer) { return ""; }
    default void endResourceApproachDuty(String outcome, String reason) {}
    default void observeResourceApproachRoute(VoxelRoutePlanner.Result route) {}
    default void protectResourceApproachPatch(Set<BlockPos> blocks) {}
    /** Read-only, skill-sized route preview. Does not change the active duty. */
    default MacroPlan previewMacro(MinecraftClient client, BlockPos target) {
        throw new UnsupportedOperationException("macro preview unavailable for this planner");
    }
    default void pauseForSafety(long elapsedNanos) {}
    /** An empty probe result may be unfinished, not unreachable. */
    default boolean planningPending() { return false; }
    default String lastPlanningReason() { return ""; }
    record BlockApproach(BlockPos target, BlockPos feet, Vec3d aim, boolean submerged,
        boolean swimming, VoxelRoutePlanner.Result route) {}
    record MiningApproach(BlockPos target, BlockPos feet, Vec3d aim, boolean submerged,
        boolean swimming, VoxelRoutePlanner.Result route) {}
    /** One priced route to any interchangeable marker near a resource patch. */
    record PatchAccess(
        BlockPos feet,
        VoxelRoutePlanner.Result route,
        boolean primitiveCostProfile
    ) {
        public PatchAccess(BlockPos feet, VoxelRoutePlanner.Result route) {
            this(feet, route, false);
        }
    }
    /**
     * A local excavation goal whose useful result is occupying one voxel and
     * being able to continue the skill. The continuation cells are the next
     * blocks the caller expects to traverse or mine; they deliberately do not
     * prescribe a sub-block standing coordinate.
     */
    record TacticalStepGoal(
        BlockPos feet,
        List<BlockPos> continuationCells,
        boolean allowWaterThrust
    ) {
        public TacticalStepGoal(BlockPos feet, List<BlockPos> continuationCells) {
            this(feet, continuationCells, true);
        }

        public TacticalStepGoal {
            feet = feet.toImmutable();
            continuationCells = continuationCells == null
                ? List.of()
                : continuationCells.stream()
                    .filter(java.util.Objects::nonNull)
                    .map(BlockPos::toImmutable)
                    .distinct()
                    .toList();
        }
    }
    record TunnelEstimate(double cost, int breaks, int travelSteps) {
        public static TunnelEstimate unavailable() {
            return new TunnelEstimate(Double.POSITIVE_INFINITY, Integer.MAX_VALUE, 0);
        }
    }

    /** Price one shared-frontier route to any supplied resource-patch marker. */
    default Optional<PatchAccess> planPatchAccess(MinecraftClient client,
        List<BlockPos> entries, Set<BlockPos> protectedTargets) {
        return Optional.empty();
    }

    /** Plan only the broad RUN macro to a standable surface marker. */
    default Optional<PatchAccess> planSurfaceAccess(MinecraftClient client,
        List<BlockPos> entries, Set<BlockPos> protectedTargets) {
        return planPatchAccess(client, entries, protectedTargets);
    }

    default TunnelEstimate estimateMiningTunnel(MinecraftClient client, BlockPos ore,
        Set<BlockPos> protectedTargets) {
        return TunnelEstimate.unavailable();
    }

    /** Execute the route selected by planPatchAccess without selecting again. */
    default void followPatchAccess(PatchAccess access, Set<BlockPos> protectedTargets) {
        goToPreserving(Vec3d.ofBottomCenter(access.feet()), MotorSource.AUTONOMOUS,
            0.35, protectedTargets);
    }

    /** Shared block geometry only: no resource identity or ability to mine the target. */
    default Optional<BlockApproach> planBlockApproach(MinecraftClient client, List<BlockPos> targets) {
        return Optional.empty();
    }

    default void followBlockApproach(BlockApproach approach, MotorSource source, Set<BlockPos> protectedTargets) {
        goToPreserving(Vec3d.ofBottomCenter(approach.feet()), source, 0.18, protectedTargets);
    }

    /** One cost search across boundary targets belonging to one selected patch. */
    default Optional<MiningApproach> planMiningApproach(MinecraftClient client, List<BlockPos> targets) {
        return Optional.empty();
    }

    default Optional<MiningApproach> planMiningApproach(MinecraftClient client, List<BlockPos> targets, Set<BlockPos> protectedBlocks) {
        return planMiningApproach(client, targets);
    }

    /** Continue one committed patch with a small query, without upper staging or patch comparison. */
    default Optional<MiningApproach> planLocalMiningApproach(MinecraftClient client, List<BlockPos> targets,
        Set<BlockPos> protectedBlocks) {
        return planMiningApproach(client, targets, protectedBlocks);
    }

    default void followMiningApproach(MiningApproach approach, MotorSource source, Set<BlockPos> protectedTargets) {
        goToPreserving(Vec3d.ofBottomCenter(approach.feet()), source, 0.18, protectedTargets);
    }
    record RouteProbe(
        boolean reachable,
        int routeNodes,
        int swimSteps,
        int placementSteps,
        int expanded,
        double cost,
        String reason
    ) {
    }

    default void goTo(Vec3d goal) {
        goTo(goal, MotorSource.AUTONOMOUS);
    }

    default void goTo(Vec3d goal, MotorSource source) {
        goTo(goal, source, 0.65);
    }

    void goTo(Vec3d goal, MotorSource source, double arrivalRadius);

    /** Operator test duty that uses the normal A* travel implementation. */
    default void getTo(Vec3d goal) {
        goTo(goal);
    }

    /** Legacy direct-coordinate getto with a route display, outside the resource collector. */
    default void getToWithNodes(Vec3d goal, java.util.function.Consumer<JsonObject> observer) {
        throw new UnsupportedOperationException("route visualization unavailable for this planner");
    }

    /** Execute a route that must not contain a sprint-jump transition. This is
     * used by recorded construction procedures whose demonstrated stance path
     * runs beside or over a live hazard. */
    default void goToWithoutSprintJump(Vec3d goal, MotorSource source, double arrivalRadius) {
        goTo(goal, source, arrivalRadius);
    }

    /** Navigate to a symbolic feet/support contract. Implementations that do
     * not expose quantized settlement retain point-goal compatibility. */
    default void goToStance(QuantizedStanceGoal goal, MotorSource source) {
        if (goal.forbidSprintJump()) {
            goToWithoutSprintJump(goal.navigationPoint(), source, goal.arrivalRadius());
        } else {
            goTo(goal.navigationPoint(), source, goal.arrivalRadius());
        }
    }

    default void goToStancePreserving(QuantizedStanceGoal goal, MotorSource source, Set<BlockPos> preserved) {
        goToStance(goal, source);
    }

    /** Navigate to a symbolic support contract without excavation. */
    default void goToStanceWithoutDigging(QuantizedStanceGoal goal, MotorSource source) {
        goToWithoutDigging(goal.navigationPoint(), source, goal.arrivalRadius());
    }

    /** Reach and settle on a stance using terrain already present. */
    default void goToStanceWithoutEdits(QuantizedStanceGoal goal, MotorSource source) {
        throw new UnsupportedOperationException("stance navigation without terrain edits is unavailable");
    }

    /** Dig-capable route that must not use any supplied block as corridor
     * material. Used while excavating toward a valuable buried target. */
    default void goToPreserving(
        Vec3d goal,
        MotorSource source,
        double arrivalRadius,
        Set<BlockPos> preservedBlocks
    ) {
        goTo(goal, source, arrivalRadius);
    }

    /** One nearby excavation movement with a small planning horizon. */
    default void goToTacticalStepPreserving(
        Vec3d goal,
        MotorSource source,
        Set<BlockPos> preservedBlocks
    ) {
        goToPreserving(goal, source, 0.18, preservedBlocks);
    }

    default void goToTacticalStepPreserving(
        TacticalStepGoal goal,
        MotorSource source,
        Set<BlockPos> preservedBlocks
    ) {
        goToTacticalStepPreserving(Vec3d.ofBottomCenter(goal.feet()), source, preservedBlocks);
    }

    /** Nearby excavation step that cannot invent intermediate scaffold
     * placements. Portal approach uses this; its one permitted placement is
     * the separately named final stance support. */
    default void goToTacticalStepPreservingWithoutPlacement(
        Vec3d goal,
        MotorSource source,
        Set<BlockPos> preservedBlocks
    ) {
        goToTacticalStepPreserving(goal, source, preservedBlocks);
    }

    /** Final exact stance search after broad travel and local excavation have
     * brought the actor near the target. The native implementation keeps this
     * search local while still permitting the final support placement. */
    default void goToLocalStancePreserving(
        QuantizedStanceGoal goal,
        MotorSource source,
        Set<BlockPos> preservedBlocks
    ) {
        goToStance(goal, source);
    }

    /** Route without excavation. Safe inventory-bounded scaffold placement may
     * still be used by implementations that expose placement transitions. */
    default void goToWithoutDigging(Vec3d goal, MotorSource source, double arrivalRadius) {
        goTo(goal, source, arrivalRadius);
    }

    /** Surface travel without excavation or speculative scaffolding. */
    default void goToGroundOnly(Vec3d goal, MotorSource source, double arrivalRadius) {
        goToWithoutDigging(goal, source, arrivalRadius);
    }

    void cancel(String reason);

    default void cancel(MinecraftClient client, String reason) {
        cancel(reason);
    }

    void tick(MinecraftClient client, MotorIntentBus bus, long nowNanos);

    /** Opens or closes the planner's tick-rate raycast input without stopping
     * the BODY's short rolling visual memory. */
    default void setRaycastPerceptionEnabled(boolean enabled) {
    }

    /** Delivers one immutable tick-rate dual-raycast observation. */
    default void observeRaycast(JsonObject observation) {
    }

    RouteProbe probe(MinecraftClient client, Vec3d goal);

    /** Select one reachable goal with a single search when supported by the
     * planner. The compatibility fallback preserves test and alternate planner
     * implementations, although it may probe candidates one by one. */
    default Optional<BlockPos> findReachableGoal(
        MinecraftClient client,
        List<BlockPos> candidateGoals
    ) {
        for (BlockPos goal : candidateGoals) {
            if (probe(client, Vec3d.ofBottomCenter(goal)).reachable()) {
                return Optional.of(goal.toImmutable());
            }
            if (planningPending()) return Optional.empty();
        }
        return Optional.empty();
    }

    /** Select one reachable dig-capable goal while preserving valuable blocks.
     * Native planners can evaluate the interchangeable goals in one A* search;
     * the default keeps alternate/test planners compatible. */
    default Optional<BlockPos> findReachableGoalPreserving(
        MinecraftClient client,
        List<BlockPos> candidateGoals,
        Set<BlockPos> preservedBlocks
    ) {
        for (BlockPos goal : candidateGoals) {
            if (probePreserving(client, Vec3d.ofBottomCenter(goal), preservedBlocks).reachable()) {
                return Optional.of(goal.toImmutable());
            }
            if (planningPending()) return Optional.empty();
        }
        return Optional.empty();
    }

    /** Select a reachable candidate without allowing the route probe to mine
     * terrain. Interaction targets such as fluid sources use this so target
     * selection cannot silently alter the work site. */
    default Optional<BlockPos> findReachableGoalWithoutDigging(
        MinecraftClient client,
        List<BlockPos> candidateGoals
    ) {
        for (BlockPos goal : candidateGoals) {
            if (probeWithoutDigging(client, Vec3d.ofBottomCenter(goal)).reachable()) {
                return Optional.of(goal.toImmutable());
            }
            if (planningPending()) return Optional.empty();
        }
        return Optional.empty();
    }

    default Optional<BlockPos> findReachableGroundGoal(
        MinecraftClient client,
        List<BlockPos> candidateGoals
    ) {
        return findReachableGoalWithoutDigging(client, candidateGoals);
    }

    /** Dig-capable route probe that preserves valuable target blocks. */
    default RouteProbe probePreserving(
        MinecraftClient client,
        Vec3d goal,
        Set<BlockPos> preservedBlocks
    ) {
        return probe(client, goal);
    }

    /** Probe ordinary movement without allowing excavation edges. */
    default RouteProbe probeWithoutDigging(MinecraftClient client, Vec3d goal) {
        return probe(client, goal);
    }

    JsonObject status();
}
