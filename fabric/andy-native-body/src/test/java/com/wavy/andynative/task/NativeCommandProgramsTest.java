package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.util.List;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class NativeCommandProgramsTest {
    @Test
    void utilityBlockUseNeedsNoSyntheticInventoryItem() {
        var program = NativeCommandPrograms.useBlock(
            new BlockPos(3, 64, -2),
            "open utility"
        );
        var action = program.getAsJsonArray("actions").get(0).getAsJsonObject();
        assertEquals("use_item_on_block", action.get("type").getAsString());
        assertFalse(action.getAsJsonObject("fields").has("item"));
    }

    @Test
    void mapsInventoryItemsToPlacedWorldBlocks() {
        assertEquals("crafting_table", NativeCommandPrograms.placedBlockForItem("minecraft:crafting_table"));
        assertEquals("redstone_wire", NativeCommandPrograms.placedBlockForItem("redstone"));
        assertEquals("water", NativeCommandPrograms.placedBlockForItem("water_bucket"));
    }

    @Test
    void submergedGravelBreakCarriesItsPrevalidatedStanceAndSwimRequirement() {
        BlockPos target = new BlockPos(3, 40, -2);
        var stance = new NativeTargeting.InteractionStance(
            new BlockPos(2, 40, -2),
            target,
            new Vec3d(3.01, 40.5, -1.5)
        );
        var action = NativeCommandPrograms.breakBlock(target, stance, true, "gravel")
            .getAsJsonArray("actions").get(0).getAsJsonObject();
        var fields = action.getAsJsonObject("fields");
        assertEquals(true, fields.get("allow_water_stance").getAsBoolean());
        assertEquals(true, fields.get("require_swimming_stance").getAsBoolean());
        assertEquals(2, fields.getAsJsonObject("preferred_stance").get("x").getAsInt());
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
