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

    /** Navigate to a symbolic support contract without excavation. */
    default void goToStanceWithoutDigging(QuantizedStanceGoal goal, MotorSource source) {
        goToWithoutDigging(goal.navigationPoint(), source, goal.arrivalRadius());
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

    /** Route without excavation. Safe inventory-bounded scaffold placement may
     * still be used by implementations that expose placement transitions. */
    default void goToWithoutDigging(Vec3d goal, MotorSource source, double arrivalRadius) {
        goTo(goal, source, arrivalRadius);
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
        }
        return Optional.empty();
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
