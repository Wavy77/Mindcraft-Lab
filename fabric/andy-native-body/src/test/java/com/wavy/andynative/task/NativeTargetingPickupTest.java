package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class NativeTargetingPickupTest {
    @Test
    void acceptsOnlyFinalStancesInsideItemPickupNeighborhood() {
        BlockPos feet = new BlockPos(0, 64, 0);

        assertTrue(NativeTargeting.itemWithinPickupReach(new Vec3d(1.25, 64.2, 0.5), feet));
        assertTrue(NativeTargeting.itemWithinPickupReach(new Vec3d(0.5, 65.9, 0.5), feet));
        assertFalse(NativeTargeting.itemWithinPickupReach(new Vec3d(2.0, 64.2, 0.5), feet));
        assertFalse(NativeTargeting.itemWithinPickupReach(new Vec3d(0.5, 67.0, 0.5), feet));
    }

    @Test
    void lastObservedLogPositionRejectsTheStaleAlreadyAtGoalStance() {
        Vec3d observedDrop = new Vec3d(-397.291, 64.375, 212.484);

        assertFalse(NativeTargeting.itemWithinPickupReach(
            observedDrop,
            new BlockPos(-396, 64, 212)
        ));
        assertTrue(NativeTargeting.itemWithinPickupReach(
            observedDrop,
            new BlockPos(-397, 64, 212)
        ));
    }

    @Test
    void starterStoneDropOutsideClearCorridorCanUseAHeadClearanceGoal() {
        Vec3d observedDrop = new Vec3d(-408.72265625, 59, 188.875);
        BlockPos corridor = new BlockPos(-409, 59, 187);
        BlockPos clearable = new BlockPos(-409, 59, 188);

        assertFalse(NativeTargeting.itemWithinPickupReach(observedDrop, corridor));
        assertTrue(NativeTargeting.itemWithinPickupReach(observedDrop, clearable));
        assertTrue(NativeTargeting.pickupRecoveryEndpointAllowed(true, true, false, true, false));
    }
}
