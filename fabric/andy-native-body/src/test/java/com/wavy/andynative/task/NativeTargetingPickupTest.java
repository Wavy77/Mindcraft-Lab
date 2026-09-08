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
}
