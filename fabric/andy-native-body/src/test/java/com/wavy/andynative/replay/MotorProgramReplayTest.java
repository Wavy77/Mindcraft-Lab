package com.wavy.andynative.replay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.task.InteractionRayPolicy;
import com.wavy.andynative.task.NativeTargeting;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class MotorProgramReplayTest {
    @Test
    void preservesRotatedRecordedPlayerPositionAsSubBlockViewpoint() {
        JsonObject action = new JsonObject();
        JsonObject fields = new JsonObject();
        JsonObject playerPosition = new JsonObject();
        playerPosition.addProperty("x", -404.51);
        playerPosition.addProperty("y", 64.0);
        playerPosition.addProperty("z", 219.66);
        fields.add("player_pos", playerPosition);
        action.add("fields", fields);

        Vec3d recorded = MotorProgramReplay.recordedPlayerPosition(action);
        assertEquals(-404.51, recorded.x);
        assertEquals(64.0, recorded.y);
        assertEquals(219.66, recorded.z);
    }

    @Test
    void preservesDistinctMotorEpisodeViewpointOrderWithoutAveraging() {
        JsonObject action = new JsonObject();
        JsonObject fields = new JsonObject();
        JsonArray priors = new JsonArray();
        priors.add(prior("newest.jsonl", -404.30, 64.0, 224.42));
        priors.add(prior("older.jsonl", -405.26, 64.0, 223.31));
        fields.add("motor_priors", priors);
        action.add("fields", fields);

        var recorded = MotorProgramReplay.recordedPlayerPositions(action);
        assertEquals(2, recorded.size());
        assertEquals("newest.jsonl", recorded.get(0).episode());
        assertEquals(-404.30, recorded.get(0).position().x);
        assertEquals("older.jsonl", recorded.get(1).episode());
        assertEquals(-405.26, recorded.get(1).position().x);
    }

    @Test
    void choosesTheMatchingSymbolicFailureEdgeForWrongCoolingBlocks() {
        JsonObject action = new JsonObject();
        JsonObject edge = new JsonObject();
        JsonArray cases = new JsonArray();
        JsonObject stone = new JsonObject();
        stone.addProperty("block", "stone");
        stone.addProperty("target", "repair_cast");
        cases.add(stone);
        edge.add("cases", cases);
        edge.addProperty("otherwise", "failure");
        action.add("failure_edge", edge);

        assertEquals("repair_cast", MotorProgramReplay.failureTarget(action, "minecraft:stone"));
        assertEquals(null, MotorProgramReplay.failureTarget(action, "minecraft:air"));
    }

    @Test
    void compilesRecordedStandingOnBlockIntoTheAuthoritativeFeetGoal() {
        JsonObject action = new JsonObject();
        JsonObject fields = new JsonObject();
        fields.add("standing_on", coordinate(-405, 63, 219));
        fields.addProperty("sprint_forbidden", true);
        action.add("fields", fields);
        Vec3d recorded = new Vec3d(-405.2997, 64.0, 218.9305);
        NativeTargeting.InteractionStance geometricStance = new NativeTargeting.InteractionStance(
            new BlockPos(-406, 64, 218),
            new BlockPos(-406, 63, 220),
            Vec3d.ofCenter(new BlockPos(-406, 63, 220))
        );

        var goal = MotorProgramReplay.quantizedStanceGoal(
            action,
            geometricStance,
            recorded
        );

        assertEquals(new BlockPos(-405, 63, 219), goal.requiredSupport());
        assertEquals(new BlockPos(-405, 64, 219), goal.feet());
        assertTrue(goal.forbidSprintJump());
    }

    @Test
    void bucketPickupUsesTheSourceFluidCellAndSourceOnlyRay() {
        JsonObject action = interactionAction("use_bucket");
        JsonObject fields = action.getAsJsonObject("fields");
        fields.add("result_coord", coordinate(4, 63, 9));
        fields.add("clicked_block", coordinate(4, 62, 9));

        BlockPos outcome = new BlockPos(4, 63, 9);
        assertEquals(InteractionRayPolicy.SOURCE_FLUID, MotorProgramReplay.interactionRayPolicy(action));
        assertEquals(outcome, MotorProgramReplay.interactionRayTarget(action, outcome));
    }

    @Test
    void placementAndMiningRetainBlockRaySemantics() {
        JsonObject placement = interactionAction("place_fluid");
        placement.getAsJsonObject("fields").add("clicked_block", coordinate(8, 61, -2));

        assertEquals(InteractionRayPolicy.BLOCK, MotorProgramReplay.interactionRayPolicy(placement));
        assertEquals(
            new BlockPos(8, 61, -2),
            MotorProgramReplay.interactionRayTarget(placement, new BlockPos(8, 62, -2))
        );
    }

    @Test
    void symbolicActionCannotCompleteBeforeItsInteractionIsIssued() {
        JsonObject placement = interactionAction("place_fluid");
        JsonObject breaking = interactionAction("break_block");

        assertFalse(MotorProgramReplay.requiredInteractionSatisfied(placement, false));
        assertTrue(MotorProgramReplay.requiredInteractionSatisfied(placement, true));
        assertFalse(MotorProgramReplay.requiredInteractionSatisfied(breaking, false));
        assertTrue(MotorProgramReplay.requiredInteractionSatisfied(breaking, true));

        placement.getAsJsonObject("fields").addProperty("allow_preexisting_result", true);
        assertTrue(MotorProgramReplay.requiredInteractionSatisfied(placement, false));
    }

    @Test
    void residualFlowingWaterCannotSatisfySourceWaterPlacement() {
        assertFalse(MotorProgramReplay.fluidPlacementResultSatisfied(
            "water", "water", false, true
        ));
        assertTrue(MotorProgramReplay.fluidPlacementResultSatisfied(
            "water", "water", true, true
        ));
        assertFalse(MotorProgramReplay.fluidPlacementResultSatisfied(
            "water", "lava", true, true
        ));
    }

    @Test
    void fluidPlacementRequiresCausalBucketConsumption() {
        assertFalse(MotorProgramReplay.bucketPlacementHasCausalEvidence(false, 1, 0));
        assertFalse(MotorProgramReplay.bucketPlacementHasCausalEvidence(true, 1, 1));
        assertTrue(MotorProgramReplay.bucketPlacementHasCausalEvidence(true, 1, 0));
    }

    @Test
    void bucketPickupAcceptsIndependentPositiveEvidence() {
        assertEquals(
            "inventory_delta:lava_bucket",
            MotorProgramReplay.bucketPickupEvidence(
                true, "lava", 1, 2, "bucket", "bucket", "lava"
            )
        );
        assertEquals(
            "held_item_transition:water_bucket",
            MotorProgramReplay.bucketPickupEvidence(
                true, "water", 0, 0, "minecraft:bucket", "minecraft:water_bucket", "water"
            )
        );
        assertEquals(
            "source_removed:lava",
            MotorProgramReplay.bucketPickupEvidence(
                true, "lava", 1, 1, "bucket", "bucket", ""
            )
        );
    }

    @Test
    void emptyBucketsDoNotInvalidateAConfirmedPickup() {
        assertEquals(
            "inventory_delta:lava_bucket,held_item_transition:lava_bucket,source_removed:lava",
            MotorProgramReplay.bucketPickupEvidence(
                true, "lava", 0, 1, "bucket", "lava_bucket", "air"
            )
        );
        assertEquals(
            "",
            MotorProgramReplay.bucketPickupEvidence(
                false, "lava", 0, 1, "bucket", "lava_bucket", "air"
            )
        );
    }

    private static JsonObject interactionAction(String type) {
        JsonObject action = new JsonObject();
        action.addProperty("type", type);
        action.add("fields", new JsonObject());
        return action;
    }

    private static JsonObject prior(String episode, double x, double y, double z) {
        JsonObject prior = new JsonObject();
        prior.addProperty("episode", episode);
        JsonObject position = new JsonObject();
        position.addProperty("x", x);
        position.addProperty("y", y);
        position.addProperty("z", z);
        prior.add("player_pos", position);
        return prior;
    }

    private static JsonObject coordinate(int x, int y, int z) {
        JsonObject result = new JsonObject();
        result.addProperty("x", x);
        result.addProperty("y", y);
        result.addProperty("z", z);
        return result;
    }
}
