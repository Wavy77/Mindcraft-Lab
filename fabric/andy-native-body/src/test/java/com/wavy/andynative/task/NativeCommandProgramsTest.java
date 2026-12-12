package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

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

    @Test
    void localAlcoveAlwaysClearsHeadBeforeTargetAndNeverItsSupport() {
        BlockPos target = new BlockPos(11, 64, -4);
        List<BlockPos> clearance = NativeCommandPrograms.localAlcoveBreakOrder(
            target,
            false,
            false
        );
        assertEquals(List.of(target.up(), target), clearance);
        assertFalse(clearance.contains(target.down()));
        assertEquals(List.of(target), NativeCommandPrograms.localAlcoveBreakOrder(
            target,
            true,
            false
        ));
        assertEquals(List.of(target.up()), NativeCommandPrograms.localAlcoveBreakOrder(
            target,
            false,
            true
        ));
    }

    @Test
    void currentEyePlacementCarriesTheVerifiedViewpoint() {
        BlockPos target = new BlockPos(11, 64, -4);
        Vec3d position = new Vec3d(10.4, 64.0, -3.6);
        Vec3d aim = new Vec3d(11.5, 63.999, -3.5);
        var placement = NativeCommandPrograms.currentEyeFloorPlacementProgram(
            "minecraft:crafting_table",
            "place table",
            target,
            aim,
            position,
            new BlockPos(10, 63, -4)
        );
        var actions = placement.program().getAsJsonArray("actions");
        assertEquals(1, actions.size());
        assertTrue(placement.clearanceProgram().isEmpty());
        var fields = actions.get(0).getAsJsonObject().getAsJsonObject("fields");
        assertEquals("current_eye_support", fields.get("placement_strategy").getAsString());
        assertEquals("place", fields.get("primitive_action").getAsString());
        assertEquals(10.4, fields.getAsJsonObject("player_pos").get("x").getAsDouble());
        assertEquals(11.5, fields.getAsJsonObject("aim_point").get("x").getAsDouble());
        assertEquals(10, fields.getAsJsonObject("preferred_stance").get("x").getAsInt());
        assertEquals(63, fields.getAsJsonObject("standing_on").get("y").getAsInt());
    }

    @Test
    void localAlcoveProgramIsFailStopAndRetainsFloorThroughEveryBreak() {
        BlockPos target = new BlockPos(11, 64, -4);
        BlockPos retainedFloor = target.down();
        var placement = NativeCommandPrograms.localFloorAlcovePlacementProgram(
            "crafting_table",
            "place table",
            target,
            List.of(target.up(), target),
            net.minecraft.util.math.Direction.WEST,
            new Vec3d(11.001, 65.5, -3.5),
            new Vec3d(10.4, 64.0, -3.6),
            new BlockPos(10, 63, -4)
        );
        var program = placement.program();
        assertTrue(program.get("fail_stop").getAsBoolean());
        var actions = program.getAsJsonArray("actions");
        assertEquals(3, actions.size());
        assertEquals("break_block", actions.get(0).getAsJsonObject().get("type").getAsString());
        assertEquals("clear_head", actions.get(0).getAsJsonObject()
            .getAsJsonObject("fields").get("primitive_role").getAsString());
        assertEquals("break_block", actions.get(1).getAsJsonObject().get("type").getAsString());
        assertEquals("clear_target", actions.get(1).getAsJsonObject()
            .getAsJsonObject("fields").get("primitive_role").getAsString());
        assertEquals("place_block", actions.get(2).getAsJsonObject().get("type").getAsString());
        var clearance = placement.clearanceProgram().orElseThrow();
        assertTrue(clearance.get("fail_stop").getAsBoolean());
        assertEquals(actions.asList().subList(0, 2), clearance.getAsJsonArray("actions").asList());
        assertEquals(3, actions.size());
        assertEquals(retainedFloor.getY(), actions.get(2).getAsJsonObject()
            .getAsJsonObject("fields").getAsJsonObject("clicked_block").get("y").getAsInt());
        for (int index = 0; index < 2; index++) {
            var broken = actions.get(index).getAsJsonObject()
                .getAsJsonObject("fields").getAsJsonObject("result_coord");
            assertFalse(broken.get("x").getAsInt() == retainedFloor.getX()
                && broken.get("y").getAsInt() == retainedFloor.getY()
                && broken.get("z").getAsInt() == retainedFloor.getZ());
            assertTrue(actions.get(index).getAsJsonObject()
                .getAsJsonObject("fields").has("player_pos"));
        }
    }

    private static int horizontalSquaredDistance(BlockPos left, BlockPos right) {
        int dx = left.getX() - right.getX();
        int dz = left.getZ() - right.getZ();
        return dx * dx + dz * dz;
    }
}
