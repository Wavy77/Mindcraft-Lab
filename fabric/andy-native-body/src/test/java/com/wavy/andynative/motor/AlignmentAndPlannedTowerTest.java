package com.wavy.andynative.motor;

import static org.junit.jupiter.api.Assertions.*;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import org.junit.jupiter.api.Test;

final class AlignmentAndPlannedTowerTest {
    @Test void looseAlignmentAcceptsBodyInsideColumnAndStrictCenteringRemainsSeparate() {
        var column = new BlockPos(-2, 64, 3);
        var slightlyOffCenter = new Box(-1.98, 64, 3.2, -1.38, 65.8, 3.8);
        assertTrue(IsAlignedFunction.isAligned(slightlyOffCenter, column));
        assertFalse(AlignFunction.centered(slightlyOffCenter, column));
        assertFalse(IsAlignedFunction.isAligned(slightlyOffCenter.offset(-.03, 0, 0), column));
        var align = AlignFunction.align();
        assertTrue(align.tick(new AlignFunction.Observation(false, true, 2, 0)).forward());
        assertTrue(align.tick(new AlignFunction.Observation(true, false, 0, 0)).completed());
    }
    @Test void towerWaitsForRayThenUsesExistingHeldMotorWithoutCenterAngleGate() {
        var tower = new PlannedTowerUp(64, 65, 0);
        assertFalse(tower.tick(new PlannedTowerUp.Observation(64, false, false, 0, 10, 1)).jump());
        var takeoff = tower.tick(new PlannedTowerUp.Observation(64, false, true, 0, 0, 2));
        assertTrue(takeoff.jump()); assertTrue(takeoff.use());
        var apex = tower.tick(new PlannedTowerUp.Observation(65, false, true, 0, 0, 3));
        assertFalse(apex.completed()); assertTrue(apex.use());
        var occluded = tower.tick(new PlannedTowerUp.Observation(65, false, false, 0, 2, 4));
        assertFalse(occluded.use());
        assertTrue(tower.tick(new PlannedTowerUp.Observation(65, true, true, 0, 0, 5)).completed());
    }
    @Test void primitiveFailureReleasesInputsAndRequestsOrdinaryTowerRecovery() {
        var tower = new PlannedTowerUp(64, 65, 0);
        tower.tick(new PlannedTowerUp.Observation(64, false, true, 0, 0, 1));
        var failed = tower.tick(new PlannedTowerUp.Observation(64, false, true, 0, 0, 4_000_000_000L));
        assertTrue(failed.fallback()); assertFalse(failed.jump()); assertFalse(failed.use());
    }
}
