package com.wavy.andynative.task;
import static org.junit.jupiter.api.Assertions.*;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import org.junit.jupiter.api.Test;

final class NativeColumnAlignmentTest {
    @Test void starterHoleBodyOverlapsNeighborDespiteBeingInsideTheNominalFeetCell() {
        BlockPos column = new BlockPos(1033, 99, 950);
        Box recorded = new Box(1033.50076 - .3, 99, 950.7062 - .3,
            1033.50076 + .3, 100.8, 950.7062 + .3);
        assertFalse(NativeColumnAlignment.centered(recorded, column));
        assertTrue(NativeColumnAlignment.centered(recorded.offset(0, 0, -.2062), column));
    }
}
