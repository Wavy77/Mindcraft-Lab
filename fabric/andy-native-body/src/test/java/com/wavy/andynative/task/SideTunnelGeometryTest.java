package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import java.util.HashSet;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class SideTunnelGeometryTest {
    @Test void retainsSlowBreakingHeadTargetThenClearsFeetBeforeNextColumn() {
        BlockPos start = new BlockPos(10, 64, 20);
        var heading = SideTunnelGeometry.heading(8);
        BlockPos feet = start.south(), head = feet.up(), next = feet.south();
        Set<BlockPos> solids = new HashSet<>(Set.of(feet, head, next));
        BlockPos target = SideTunnelGeometry.obstruction(start, heading, 1, 2, null, solids::contains);
        assertEquals(head, target);
        for (int tick = 0; tick < 200; tick++) {
            assertEquals(head, SideTunnelGeometry.obstruction(start, heading, 1, 2, target, solids::contains));
        }
        solids.remove(head);
        target = SideTunnelGeometry.obstruction(start, heading, 1, 2, target, solids::contains);
        assertEquals(feet, target);
        solids.remove(feet);
        assertEquals(next, SideTunnelGeometry.obstruction(start, heading, 1, 2, target, solids::contains));
    }
    @Test void boundedTargetingNeverOpensColumnBeyondEnd() {
        BlockPos start = new BlockPos(-4, 20, -5);
        var heading = SideTunnelGeometry.heading(-90);
        assertNull(SideTunnelGeometry.obstruction(start, heading, 1, 2, null, start.east(3)::equals));
    }
    @Test void headingSnapsAndLateralCenteringDoesNotCountAsProgress() {
        BlockPos start = new BlockPos(-4, 64, -5);
        var heading = SideTunnelGeometry.heading(100);
        assertEquals(-1, heading.dx()); assertEquals(0, heading.dz());
        assertEquals(2, SideTunnelGeometry.progress(start, heading, -5.5, 400), 1e-9);
        assertEquals(0, SideTunnelGeometry.progress(start, heading, -3.5, 400), 1e-9);
    }
}
