package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.util.List;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class NativeCommandProgramsTest {
    @Test
    void mapsInventoryItemsToPlacedWorldBlocks() {
        assertEquals("crafting_table", NativeCommandPrograms.placedBlockForItem("minecraft:crafting_table"));
        assertEquals("redstone_wire", NativeCommandPrograms.placedBlockForItem("redstone"));
        assertEquals("water", NativeCommandPrograms.placedBlockForItem("water_bucket"));
    }

    @Test
    void nearbyPlacementCandidatesExcludePlayerFeetAndPreferNearestSquares() {
        BlockPos origin = new BlockPos(10, 64, -4);
        List<BlockPos> candidates = NativeCommandPrograms.placementCandidates(origin, 2);
        assertEquals(24, candidates.size());
        assertFalse(candidates.contains(origin));
        assertEquals(1, horizontalSquaredDistance(origin, candidates.getFirst()));
        assertEquals(8, horizontalSquaredDistance(origin, candidates.getLast()));
    }

    private static int horizontalSquaredDistance(BlockPos left, BlockPos right) {
        int dx = left.getX() - right.getX();
        int dz = left.getZ() - right.getZ();
        return dx * dx + dz * dz;
    }
}
