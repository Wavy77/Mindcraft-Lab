package com.wavy.andynative.replay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.task.InteractionRayPolicy;
import com.wavy.andynative.task.NativeTargeting;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class MotorProgramReplayTest {
    @Test
    void waterAndLavaPickupIgnoreTheLegacyTemplateFace() {
        for (String fluid : new String[] { "water", "lava" }) {
            JsonObject action = new JsonObject();
            action.addProperty("type", "use_bucket");
            JsonObject fields = new JsonObject();
            fields.addProperty("target_fluid", fluid);
            fields.addProperty("clicked_face", "west");
            fields.add("result_coord", coordinate(1048, 75, 959));
            action.add("fields", fields);

            // Covers old programs that infer source-fluid policy from use_bucket,
            // as well as current programs with an explicit raycast mode.
            assertTrue(MotorProgramReplay.expectedFace(action).isEmpty());
            fields.addProperty("raycast_mode", "source_fluid");
            assertTrue(MotorProgramReplay.expectedFace(action).isEmpty());
            assertEquals(new BlockPos(1048, 75, 959),
                MotorProgramReplay.interactionRayTarget(action, new BlockPos(1048, 75, 959)));
        }
    }

    @Test
    void blockAndFluidPlacementRetainTheirAttachmentFace() {
        for (String type : new String[] { "place_block", "place_fluid", "break_block" }) {
            JsonObject action = new JsonObject();
            action.addProperty("type", type);
            JsonObject fields = new JsonObject();
            fields.addProperty("clicked_face", "west");
            action.add("fields", fields);

            assertEquals(Direction.WEST, MotorProgramReplay.expectedFace(action).orElseThrow());
        }
    }

    @Test void completedSupportRepairBecomesARestorationRequirementInsteadOfACoordinateBan() {
        JsonArray actions = new JsonArray();
        JsonObject support = new JsonObject();
        support.addProperty("type", "place_block");
        JsonObject supportFields = new JsonObject();
        supportFields.addProperty("replay_recovery", true);
        supportFields.add("result_coord", coordinate(997, 58, 1293));
        supportFields.add("clicked_block", coordinate(997, 57, 1293));
        support.add("fields", supportFields);
        actions.add(support);
        JsonObject obstruction = new JsonObject();
        obstruction.addProperty("type", "break_block");
        JsonObject obstructionFields = new JsonObject();
        obstructionFields.addProperty("replay_recovery", true);
        obstructionFields.add("result_coord", coordinate(998, 59, 1293));
        obstruction.add("fields", obstructionFields);
        actions.add(obstruction);

        var requirements = new com.wavy.andynative.planner.ConstructionRequirements();
        java.util.Map<BlockPos,com.wavy.andynative.planner.ConstructionRequirements.Cell> cells=new java.util.HashMap<>();
        var target=new BlockPos(997,58,1293);
        cells.put(target,new com.wavy.andynative.planner.ConstructionRequirements.Cell("dirt",true,false));
        requirements.initialize(actions,cells::get);
        requirements.completed(support,cells::get);
        cells.put(target,new com.wavy.andynative.planner.ConstructionRequirements.Cell("air",false,true));
        var repairs=requirements.repairsBefore(null,cells::get);
        assertEquals(1,repairs.size());
        assertEquals(target,repairs.getFirst().position());
        assertEquals("dirt",repairs.getFirst().block());
        assertEquals(1,requirements.restorationCost(target));
    }

    @Test void eachMotorPriorOwnsItsSupportInsteadOfUsingTheLegacyTemplateSupport() {
        JsonObject first = prior("preferred.jsonl", 998.0865, 59, 1290.762);
        JsonObject second = prior("fallback.jsonl", 999.6065, 59, 1292.006);
        JsonObject action = actionWithPrior(first);
        action.getAsJsonObject("fields").getAsJsonArray("motor_priors").add(second);
        action.getAsJsonObject("fields").add("standing_on", coordinate(999, 58, 1292));
        var priors = MotorProgramReplay.recordedPlayerPositions(action);
        assertEquals(new BlockPos(998, 58, 1290), priors.getFirst().support());
        assertEquals(new BlockPos(999, 58, 1292), priors.getLast().support());
        assertEquals(BlockPos.ofFloored(priors.getFirst().position()), priors.getFirst().support().up());
    }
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
    void recordedHeadPoseRanksTheFirstRayWithoutBecomingARequirement() {
        JsonObject action = new JsonObject();
        JsonObject fields = new JsonObject();
        JsonArray priors = new JsonArray();
        JsonObject prior = prior("look.jsonl", 10.0, 64.0, 20.0);
        prior.addProperty("yaw", 0.0);
        prior.addProperty("pitch", 0.0);
        priors.add(prior);
        fields.add("motor_priors", priors);
        action.add("fields", fields);

        var viewpoint = MotorProgramReplay.recordedPlayerPositions(action).getFirst();
        Vec3d aim = MotorProgramReplay.recordedAimPoint(
            viewpoint, 1.62, 4.5, new Vec3d(1.0, 2.0, 3.0));

        assertEquals(10.0, aim.x, 1.0E-9);
        assertEquals(65.62, aim.y, 1.0E-9);
        assertEquals(24.5, aim.z, 1.0E-9);

        var noHeadPose = MotorProgramReplay.recordedPlayerPositions(
            actionWithPrior(prior("fallback.jsonl", 10.0, 64.0, 20.0))).getFirst();
        Vec3d fallback = new Vec3d(1.0, 2.0, 3.0);
        assertEquals(fallback, MotorProgramReplay.recordedAimPoint(
            noHeadPose, 1.62, 4.5, fallback));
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
        Vec3d recorded = new Vec3d(-405.2997, 64.0, 218.9305);
        NativeTargeting.InteractionStance geometricStance = new NativeTargeting.InteractionStance(
            new BlockPos(-406, 64, 218),
            new BlockPos(-406, 63, 220),
            Vec3d.ofCenter(new BlockPos(-406, 63, 220))
        );

        var plan = InteractionStancePlan.recorded(
            geometricStance,
            recorded,
            new BlockPos(-405, 63, 219),
            "tower.jsonl",
            true
        );
        var goal = plan.quantizedGoal(0.18, true, true);

        assertEquals(InteractionStancePlan.Source.RECORDED, plan.source());
        assertEquals(new BlockPos(-405, 63, 219), goal.requiredSupport());
        assertEquals(new BlockPos(-405, 64, 219), goal.feet());
        assertTrue(goal.forbidSprintJump());
        assertTrue(goal.replayRecordedSneakOnFinalApproach());
    }

    @Test
    void generatedFallbackDoesNotTurnRecordedSneakIntoAWorldRule() {
        NativeTargeting.InteractionStance generatedStance = new NativeTargeting.InteractionStance(
            new BlockPos(-407, 64, 221),
            new BlockPos(-405, 63, 220),
            Vec3d.ofCenter(new BlockPos(-405, 63, 220))
        );

        var plan = InteractionStancePlan.generated(
            InteractionStancePlan.Source.GENERATED,
            generatedStance
        );
        var goal = plan.quantizedGoal(0.18, true, false);

        assertEquals(new BlockPos(-407, 63, 221), goal.requiredSupport());
        assertEquals(Vec3d.ofBottomCenter(generatedStance.feet()), plan.navigationPoint());
        assertFalse(goal.replayRecordedSneakOnFinalApproach());
    }

    @Test
    void localNudgeUsesStrafeWithoutTurningAwayFromTheInteraction() {
        var right = MotorProgramReplay.localMovementToward(-1.0, 0.0, 0.0, 0.02);
        assertFalse(right.forward());
        assertTrue(right.right());
        assertFalse(right.left());

        var diagonal = MotorProgramReplay.localMovementToward(-1.0, 1.0, 0.0, 0.02);
        assertTrue(diagonal.forward());
        assertTrue(diagonal.right());
    }

    @Test
    void localNudgeStopsInsideItsFeedbackDeadband() {
        var stopped = MotorProgramReplay.localMovementToward(0.01, 0.0, 0.0, 0.02);
        assertFalse(stopped.forward());
        assertFalse(stopped.backward());
        assertFalse(stopped.left());
        assertFalse(stopped.right());
    }

    @Test
    void placementOverlapUsesTheExactPlayerBodyAndTargetVolume() {
        BlockPos target = new BlockPos(210, 69, 136);
        Box observedFailurePose = new Box(
            209.9848817621943, 69.0, 136.97783575253326,
            210.5848817621943, 70.8, 137.57783575253326
        );
        Box safelyCenteredInAdjacentCell = new Box(
            210.2, 69.0, 137.2,
            210.8, 70.8, 137.8
        );

        assertTrue(MotorProgramReplay.placementBodyOverlapsTarget(
            observedFailurePose, target, 0.03));
        assertFalse(MotorProgramReplay.placementBodyOverlapsTarget(
            safelyCenteredInAdjacentCell, target, 0.03));
    }

    @Test
    void backwardPlacementProbeMovesAwayAlongTheCurrentViewAxis() {
        Vec3d current = new Vec3d(210.2848817621943, 69.0, 137.27783575253326);
        Vec3d probe = MotorProgramReplay.backwardProbePosition(current, -164.54, 0.12);

        assertTrue(probe.x < current.x);
        assertTrue(probe.z > current.z);
        assertEquals(0.12, Math.hypot(probe.x - current.x, probe.z - current.z), 1.0E-9);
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

        placement.getAsJsonObject("fields").remove("allow_preexisting_result");
        placement.getAsJsonObject("fields").addProperty("completion_mode", "ensure_state");
        assertTrue(MotorProgramReplay.requiredInteractionSatisfied(placement, false));
    }

    @Test
    void airConditionTreatsAllVanillaAirStatesAsAir() {
        assertTrue(MotorProgramReplay.blockConditionMatches("air", "air", true));
        assertTrue(MotorProgramReplay.blockConditionMatches("minecraft:air", "cave_air", true));
        assertTrue(MotorProgramReplay.blockConditionMatches("air", "void_air", true));
        assertFalse(MotorProgramReplay.blockConditionMatches("air", "stone", false));
        assertFalse(MotorProgramReplay.blockConditionMatches("stone", "cave_air", true));
        assertTrue(MotorProgramReplay.blockConditionMatches("minecraft:stone", "stone", false));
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

    private static JsonObject actionWithPrior(JsonObject prior) {
        JsonObject action = new JsonObject();
        JsonObject fields = new JsonObject();
        JsonArray priors = new JsonArray();
        priors.add(prior);
        fields.add("motor_priors", priors);
        action.add("fields", fields);
        return action;
    }

    private static JsonObject coordinate(int x, int y, int z) {
        JsonObject result = new JsonObject();
        result.addProperty("x", x);
        result.addProperty("y", y);
        result.addProperty("z", z);
        return result;
    }
    @Test void recordedPlacementUsesResolvedLedgeAndSneaksToTheUnclampedDemonstration() {
        var support = new BlockPos(1048, 72, 960);
        var pose = new Vec3d(1049.2981335523582, 73, 960.5773699473864);
        var stance = new NativeTargeting.InteractionStance(support.up(), support.north(), Vec3d.ofCenter(support.north()));
        var plan = InteractionStancePlan.recorded(stance, pose, support, "first-placement.jsonl", true);
        var goal = plan.quantizedGoal(.18, true, true);
        assertEquals(InteractionStancePlan.Source.RECORDED, plan.source());
        assertEquals(pose, goal.navigationPoint());
        assertEquals(support, goal.stagingGoal().requiredSupport());
        var moving = MotorProgramReplay.recordedEdgeMotor(.798, .077, 0, -1);
        assertTrue(moving.forward() || moving.backward() || moving.left() || moving.right());
        assertTrue(moving.sneak()); assertFalse(moving.sprint()); assertFalse(moving.jump());
        assertFalse(moving.attack()); assertFalse(moving.use());
        var arrived = MotorProgramReplay.recordedEdgeMotor(.0018, .005, 0, -1);
        assertFalse(arrived.forward() || arrived.backward() || arrived.left() || arrived.right());
        assertTrue(arrived.sneak());
    }

}
