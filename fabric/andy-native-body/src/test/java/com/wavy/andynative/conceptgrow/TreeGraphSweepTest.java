package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.assertEquals;
import org.junit.jupiter.api.Test;

final class TreeGraphSweepTest {
    @Test void oneTurnCountsAcrossTheYawWrapAndOnlyWhenTheEyeActuallyMoves() {
        double progress = 0;
        int start = 174;
        for (int total = 0; total < 360; total += 6) {
            int yaw = Math.floorMod(start + total + 180, 360) - 180;
            int next = Math.floorMod(start + total + 6 + 180, 360) - 180;
            assertEquals(progress, TreeGraphSweep.accumulateTurn(progress, yaw, yaw));
            progress = TreeGraphSweep.accumulateTurn(progress, yaw, next);
        }
        assertEquals(360, progress);
        assertEquals(354, TreeGraphSweep.accumulateTurn(progress, start, start - 6));
    }
}
