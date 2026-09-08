package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.JsonObject;
import java.util.Optional;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class NativeMotorPlannerSteeringTest {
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
}
