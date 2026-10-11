package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class ReactiveExcavationPlannerTest {
    @Test void deepAlignedTargetProducesAlternatingStairCandidates() {
        BlockPos feet = new BlockPos(0, 65, 0);
        var first = ReactiveExcavationPlanner.candidates(feet, new BlockPos(0, 54, 0), 0);
        assertEquals(new BlockPos(1, 64, 0), first.getFirst());
        var second = ReactiveExcavationPlanner.candidates(new BlockPos(1, 64, 0),
            new BlockPos(0, 54, 0), 1);
        assertTrue(second.contains(new BlockPos(0, 63, 0)));
    }

    @Test void nearOreLevelPrefersLateralExposureOverEnteringTarget() {
        BlockPos feet = new BlockPos(1, 55, 0);
        BlockPos target = new BlockPos(0, 54, 0);
        assertEquals(new BlockPos(0, 55, 0),
            ReactiveExcavationPlanner.candidates(feet, target, 0).getFirst());
        assertFalse(ReactiveExcavationPlanner.candidates(feet, target, 0).getFirst().equals(target));
    }
}
