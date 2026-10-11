package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.JsonObject;
import java.util.Optional;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class NativeMotorPlannerSteeringTest {
    @Test void onlySameColumnOneLayerDigUsesDigDownFunction() {
        BlockPos from = new BlockPos(0, 64, 0);
        var vertical = new VoxelRoutePlanner.RouteStep(from.down(), VoxelRoutePlanner.Move.DIG_DOWN,
            java.util.List.of(from.down()), java.util.List.of());
        assertTrue(NativeMotorPlanner.isStraightDownStep(from, vertical));
        var stair = new VoxelRoutePlanner.RouteStep(from.east().down(), VoxelRoutePlanner.Move.DIG_DOWN,
            java.util.List.of(from.east().down(), from.east()), java.util.List.of());
        assertFalse(NativeMotorPlanner.isStraightDownStep(from, stair));
        var drop = new VoxelRoutePlanner.RouteStep(from.down(), VoxelRoutePlanner.Move.DROP,
            java.util.List.of(), java.util.List.of());
        assertFalse(NativeMotorPlanner.isStraightDownStep(from, drop));
    }

    @Test
    void plannerCanCloseItsRaycastChannelWithoutMutatingPriorObservations() {
        NativeMotorPlanner planner = new NativeMotorPlanner();
        JsonObject observation = new JsonObject();
        observation.addProperty("client_tick", 10);

        planner.observeRaycast(observation);
        observation.addProperty("client_tick", 99);
        planner.setRaycastPerceptionEnabled(false);
        JsonObject ignored = new JsonObject();
        ignored.addProperty("client_tick", 11);
        planner.observeRaycast(ignored);

        JsonObject status = planner.status();
        assertFalse(status.get("raycast_perception_enabled").getAsBoolean());
        assertEquals(1, status.get("raycast_perception_samples").getAsLong());
        assertEquals(
            10,
            status.getAsJsonObject("latest_raycast_perception").get("client_tick").getAsInt()
        );
    }

    @Test
    void assignsEdgePositionToMinecraftSupportingBlockColumn() {
        BlockPos geometricFeet = new BlockPos(-410, 64, 230);
        BlockPos supportingBlock = new BlockPos(-411, 63, 230);

        assertEquals(
            new BlockPos(-411, 64, 230),
            NativeMotorPlanner.plannerStartFor(geometricFeet, true, Optional.of(supportingBlock))
        );
    }

    @Test
    void retainsGeometricColumnWhenMinecraftHasNoGroundSupport() {
        BlockPos geometricFeet = new BlockPos(-410, 64, 230);

        assertEquals(
            geometricFeet,
            NativeMotorPlanner.plannerStartFor(
                geometricFeet,
                false,
                Optional.of(new BlockPos(-411, 63, 230))
            )
        );
        assertEquals(
            geometricFeet,
            NativeMotorPlanner.plannerStartFor(geometricFeet, true, Optional.empty())
        );
    }

    @Test
    void waitsForTightAlignmentBeforeStartingForward() {
        assertFalse(NativeMotorPlanner.shouldDriveForward(8.01, false));
        assertTrue(NativeMotorPlanner.shouldDriveForward(8.0, false));
    }

    @Test
    void usesHysteresisToAvoidRapidForwardKeyPulses() {
        assertTrue(NativeMotorPlanner.shouldDriveForward(17.99, true));
        assertFalse(NativeMotorPlanner.shouldDriveForward(18.01, true));
    }

    @Test
    void sprintsAcrossClearRunButBrakesNearGoal() {
        assertTrue(NativeMotorPlanner.shouldSprint(4, 6.0));
        assertFalse(NativeMotorPlanner.shouldSprint(1, 6.0));
        assertFalse(NativeMotorPlanner.shouldSprint(4, 1.5));
    }

    @Test
    void replaysDemonstratedSneakOnlyOnTheFinalRouteSegment() {
        QuantizedStanceGoal stance = QuantizedStanceGoal.aboveSupport(
            new BlockPos(-405, 63, 219),
            new Vec3d(-405.2997, 64.0, 218.9305),
            0.18,
            true,
            true,
            true
        );

        assertFalse(NativeMotorPlanner.shouldReplayRecordedSneak(stance, 2, 4));
        assertTrue(NativeMotorPlanner.shouldReplayRecordedSneak(stance, 3, 4));
        assertFalse(NativeMotorPlanner.shouldReplayRecordedSneak(null, 3, 4));
    }

    @Test
    void preservesSwimControlsAcrossTheFirstNominalDryWaypoint() {
        assertTrue(NativeMotorPlanner.shouldMaintainSwimControls(false, true, false, false));
        assertTrue(NativeMotorPlanner.shouldMaintainSwimControls(false, false, true, false));
        assertTrue(NativeMotorPlanner.shouldMaintainSwimControls(false, false, false, true));
        assertTrue(NativeMotorPlanner.shouldMaintainSwimControls(true, false, false, false));
        assertFalse(NativeMotorPlanner.shouldMaintainSwimControls(false, false, false, false));
    }

    @Test
    void swimForwardWaitsForHeadingAndStopsAtACollision() {
        assertFalse(NativeMotorPlanner.shouldDriveSwimForward(20.0, false, false));
        assertTrue(NativeMotorPlanner.shouldDriveSwimForward(4.0, false, false));
        assertFalse(NativeMotorPlanner.shouldDriveSwimForward(0.0, true, true));
    }

    @Test
    void lowerSwimWaypointDoesNotSneakBlockTheDryLedgeEntry() {
        assertFalse(NativeMotorPlanner.shouldDescendInWater(-1.0, false, false, false));
        assertTrue(NativeMotorPlanner.shouldDescendInWater(-1.0, true, false, false));
        assertTrue(NativeMotorPlanner.shouldDescendInWater(-1.0, false, true, false));
        assertFalse(NativeMotorPlanner.shouldDescendInWater(0.0, true, true, true));
    }

    @Test
    void acceptsAPlainWaypointPassedInsideTheRouteCorridor() {
        assertTrue(NativeMotorPlanner.passedWaypointPlane(1.02, 0.44));
        assertFalse(NativeMotorPlanner.passedWaypointPlane(0.99, 0.10));
        assertFalse(NativeMotorPlanner.passedWaypointPlane(1.20, 0.46));
    }

    @Test void downhillTraceCanAdvanceToTheNextLowerCellWithoutClimbingBackButCannotSkipEditsOrFinalStance() {
        var drop = new VoxelRoutePlanner.RouteStep(new BlockPos(1034, 100, 955),
            VoxelRoutePlanner.Move.DROP, java.util.List.of(), java.util.List.of());
        var next = new VoxelRoutePlanner.RouteStep(new BlockPos(1035, 99, 955),
            VoxelRoutePlanner.Move.DROP, java.util.List.of(), java.util.List.of());
        assertTrue(NativeMotorPlanner.passedDescendingWaypoint(drop, next, next.feet(), 99, 1.7, .02));
        assertFalse(NativeMotorPlanner.passedDescendingWaypoint(drop, null, next.feet(), 99, 1.7, .02));
        assertFalse(NativeMotorPlanner.passedDescendingWaypoint(drop, next, next.feet(), 101, 1.7, .02));
        assertFalse(NativeMotorPlanner.passedDescendingWaypoint(drop, next, next.feet().south(), 99, 1.7, .02));
        assertFalse(NativeMotorPlanner.passedDescendingWaypoint(drop, next, next.feet(), 99, 1.7, .46));
        var edit = new VoxelRoutePlanner.RouteStep(next.feet(), VoxelRoutePlanner.Move.DIG_DOWN,
            java.util.List.of(next.feet()), java.util.List.of());
        assertFalse(NativeMotorPlanner.passedDescendingWaypoint(drop, edit, next.feet(), 99, 1.7, .02));
    }

    @Test
    void looksPastACloseVerticalWaypointInsteadOfTurningBackTowardItsCenter() {
        assertTrue(NativeMotorPlanner.shouldLookPastVerticalWaypoint(
            VoxelRoutePlanner.Move.DROP,
            0.15,
            -0.77,
            true
        ));
        assertTrue(NativeMotorPlanner.shouldLookPastVerticalWaypoint(
            VoxelRoutePlanner.Move.PLACE_UP,
            0.10,
            0.65,
            true
        ));
        assertFalse(NativeMotorPlanner.shouldLookPastVerticalWaypoint(
            VoxelRoutePlanner.Move.WALK,
            0.15,
            -0.77,
            true
        ));
        assertFalse(NativeMotorPlanner.shouldLookPastVerticalWaypoint(
            VoxelRoutePlanner.Move.DROP,
            0.50,
            -0.77,
            true
        ));
    }

    @Test
    void waterFineApproachEscalatesOnlyForObservedDisturbance() {
        assertTrue(NativeMotorPlanner.sprintForWaterFineApproach(
            true, true, false, true, true));
        assertFalse(NativeMotorPlanner.sprintForWaterFineApproach(
            true, true, false, true, false));
        assertFalse(NativeMotorPlanner.sprintForWaterFineApproach(
            false, true, false, true, true));
        assertFalse(NativeMotorPlanner.sprintForWaterFineApproach(
            true, false, false, true, true));
        assertFalse(NativeMotorPlanner.sprintForWaterFineApproach(
            true, true, true, true, true));
        assertFalse(NativeMotorPlanner.sprintForWaterFineApproach(
            true, true, false, false, true));
    }

    @Test
    void tacticalExcavationUsesFeetCellAndUsableContinuation() {
        BlockPos requested = new BlockPos(212, 55, 115);

        assertTrue(NativeMotorPlanner.tacticalStepSatisfied(requested, requested, true));
        assertFalse(NativeMotorPlanner.tacticalStepSatisfied(requested, requested, false));
        assertFalse(NativeMotorPlanner.tacticalStepSatisfied(
            requested.south(), requested, true));
    }

    @Test
    void flowingTunnelDoesNotRequireTheCellCenter() {
        BlockPos requested = new BlockPos(212, 55, 115);
        double distanceFromCenter = Math.hypot(212.5 - 212.5, 115.5 - 115.30);

        assertFalse(NativeMotorPlanner.precisePositionSatisfied(distanceFromCenter, 0.18));
        assertTrue(NativeMotorPlanner.tacticalStepSatisfied(requested, requested, true));
    }

    @Test
    void reproducedWaterDriftTraceCompletesBeforeTheOldRadiusOscillation() {
        double[] observedZ = {115.300, 115.305, 115.328, 115.308, 115.300};
        boolean previousPrecise = NativeMotorPlanner.precisePositionSatisfied(
            Math.abs(115.5 - observedZ[0]), 0.18);
        int oldPrecisionTransitions = 0;
        for (int index = 1; index < observedZ.length; index++) {
            boolean precise = NativeMotorPlanner.precisePositionSatisfied(
                Math.abs(115.5 - observedZ[index]), 0.18);
            if (precise != previousPrecise) oldPrecisionTransitions++;
            previousPrecise = precise;
        }

        assertTrue(oldPrecisionTransitions >= 2);
        assertTrue(NativeMotorPlanner.tacticalStepSatisfied(
            new BlockPos(212, 55, (int) Math.floor(observedZ[0])),
            new BlockPos(212, 55, 115),
            true
        ));
    }

    @Test
    void tacticalRouteSeparatesSprintJumpTransitionsFromWaterThrust() {
        NativeMotorPlanner planner = new NativeMotorPlanner();
        planner.goToTacticalStepPreserving(
            new PlannerPort.TacticalStepGoal(new BlockPos(4, 64, 9), java.util.List.of()),
            com.wavy.andynative.control.MotorSource.AUTONOMOUS,
            java.util.Set.of()
        );

        JsonObject status = planner.status();
        assertFalse(status.get("allow_sprint_jump_transition").getAsBoolean());
        assertTrue(status.get("allow_water_thrust").getAsBoolean());
        assertEquals("feet_cell_and_continuation", status.get("goal_completion").getAsString());
    }

    @Test
    void ordinaryPointGoalRetainsItsRequestedPrecision() {
        assertTrue(NativeMotorPlanner.precisePositionSatisfied(0.18, 0.18));
        assertFalse(NativeMotorPlanner.precisePositionSatisfied(0.181, 0.18));
    }

    @Test
    void placeUpCompletesOnActualSupportContactWithoutCenterRequirement() {
        BlockPos placed = new BlockPos(160, 65, 111);

        assertTrue(NativeMotorPlanner.placeUpLandingSatisfied(
            true,
            Optional.of(placed),
            placed
        ));
        assertFalse(NativeMotorPlanner.placeUpLandingSatisfied(
            false,
            Optional.of(placed),
            placed
        ));
        assertFalse(NativeMotorPlanner.placeUpLandingSatisfied(
            true,
            Optional.of(placed.east()),
            placed
        ));
    }
}
