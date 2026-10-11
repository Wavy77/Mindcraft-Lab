package com.wavy.andynative.task;
import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import com.wavy.andynative.planner.VoxelRoutePlanner;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

final class LocalItemPickupTest {
    @Test void nearbyGroundDropUsesDirectPursuitButDistantLowerOrAirborneNeedsPlanner() {
        assertTrue(LocalItemPickup.eligible(1.48, 0, true));
        assertTrue(LocalItemPickup.eligible(.4, .2, true));
        assertFalse(LocalItemPickup.eligible(4.1, 0, true));
        assertFalse(LocalItemPickup.eligible(1, -1, true));
        assertFalse(LocalItemPickup.eligible(1, 0, false));
    }
    @Test void livePursuitRejectsAHoleOrWallInTheSweptBodyCorridor() {
        class Ground implements VoxelRoutePlanner.Terrain {
            BlockPos obstruction, missingSupport;
            public boolean isPassable(BlockPos p) { return p.getY() >= 64 && !p.equals(obstruction); }
            public boolean hasSupport(BlockPos p) { return p.getY() == 63 && !p.equals(missingSupport); }
            public double breakCost(BlockPos p) { return Double.POSITIVE_INFINITY; }
        }
        var ground = new Ground(); var player = new Vec3d(.5, 64, .5); var drop = new Vec3d(2.5, 64, .5);
        assertTrue(LocalItemPickup.clearApproach(ground, player, drop));
        ground.missingSupport = new BlockPos(1, 63, 0);
        assertFalse(LocalItemPickup.clearApproach(ground, player, drop));
        ground.missingSupport = null; ground.obstruction = new BlockPos(1, 65, 0);
        assertFalse(LocalItemPickup.clearApproach(ground, player, drop));
    }
}
