package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

class StarterSupportStoneTest {
    @Test void drySupportedStoneIsAllowedButFluidAndOpenDropsAreNot() {
        assertTrue(NativeTargeting.safeStarterSupportStone("stone", false, true, false));
        assertFalse(NativeTargeting.safeStarterSupportStone("stone", false, false, false));
        assertFalse(NativeTargeting.safeStarterSupportStone("stone", false, true, true));
        assertFalse(NativeTargeting.safeStarterSupportStone("stone", true, true, false));
        assertFalse(NativeTargeting.safeStarterSupportStone("granite", false, true, false));
    }

    @Test void narrowShaftViewpointSurvivesReplayProgramGeneration() {
        BlockPos stone = new BlockPos(-397, 59, 214);
        Vec3d position = new Vec3d(-396.5147402809054, 60, 214.50061303322045);
        // The generic side-stance search cannot see this legitimate viewpoint.
        assertFalse(NativeTargeting.candidateStances(stone).anyMatch(stone.up()::equals));
        var stance = new NativeTargeting.InteractionStance(stone.up(), stone,
            new Vec3d(position.x, 59.99, position.z));
        var program = NativeCommandPrograms.breakBlock(stone, stance, false, "starter support stone");
        NativeCommandPrograms.bindCurrentSupportViewpoint(program, position, stone);
        var action = program.getAsJsonArray("actions").get(0).getAsJsonObject();
        var fields = action.getAsJsonObject("fields");
        assertEquals("break_block", action.get("type").getAsString());
        assertEquals(position.x, fields.getAsJsonObject("player_pos").get("x").getAsDouble());
        assertEquals(59, fields.getAsJsonObject("standing_on").get("y").getAsInt());
        assertEquals(60, fields.getAsJsonObject("preferred_stance").get("y").getAsInt());
        assertEquals("up", fields.get("clicked_face").getAsString());
        assertTrue(program.get("fail_stop").getAsBoolean());
    }
}
