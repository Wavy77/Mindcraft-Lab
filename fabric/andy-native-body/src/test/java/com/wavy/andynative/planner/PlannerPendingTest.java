package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.task.NativeTargeting;
import java.util.List;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class PlannerPendingTest {
    @Test void unfinishedFirstGoalDoesNotFallThroughToOtherCandidates() {
        PendingPlanner planner = new PendingPlanner();
        assertTrue(planner.findReachableGoal(null, List.of(BlockPos.ORIGIN, BlockPos.ORIGIN.east())).isEmpty());
        assertTrue(planner.planningPending());
        assertEquals(1, planner.probes);
        planner.pending = false;
        assertEquals(BlockPos.ORIGIN, planner.findReachableGoal(null,
            List.of(BlockPos.ORIGIN, BlockPos.ORIGIN.east())).orElseThrow());
    }

    @Test void workstationSelectionPreservesPendingThenReturnsResolvedTarget() {
        PendingPlanner planner = new PendingPlanner();
        var target = new NativeTargeting.InteractionTarget(BlockPos.ORIGIN,
            new NativeTargeting.InteractionStance(BlockPos.ORIGIN.east(), BlockPos.ORIGIN, Vec3d.ofCenter(BlockPos.ORIGIN)));
        assertTrue(NativeTargeting.firstPlannerReachable(null, planner, List.of(target)).isEmpty());
        assertTrue(planner.planningPending());
        planner.pending = false;
        assertEquals(target, NativeTargeting.firstPlannerReachable(null, planner, List.of(target)).orElseThrow());
    }

    private static final class PendingPlanner implements PlannerPort {
        boolean pending = true;
        int probes;
        public boolean planningPending() { return pending; }
        public RouteProbe probe(MinecraftClient client, Vec3d goal) {
            probes++;
            return new RouteProbe(!pending, 0, 0, 0, 0, 0, pending ? "planning_pending" : "found");
        }
        public void goTo(Vec3d goal, MotorSource source, double radius) {}
        public void cancel(String reason) {}
        public void tick(MinecraftClient client, MotorIntentBus bus, long now) {}
        public JsonObject status() { return new JsonObject(); }
    }
}
