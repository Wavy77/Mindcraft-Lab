package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class ResourceApproachTargetTest {
    @Test void resourceCollectorEligibilityStaysIndependentOfCoordinateNavigation() {
        for(String name:java.util.List.of("air","dirt","grass_block","stone","oak_log"))
            assertFalse(ResourceApproachTarget.isResource(name),name);
        for(String name:java.util.List.of("iron_ore","deepslate_iron_ore","gravel"))
            assertTrue(ResourceApproachTarget.isResource(name),name);
    }
    private static final BlockPos TARGET = new BlockPos(3, 61, 0);
    @Test void usesNormalIronAliasForBothOreVariantsAndRejectsNonResources() {
        assertEquals("iron", new ResourceApproachTarget(TARGET, "iron_ore", "getto").resourceQuery());
        assertEquals("iron", new ResourceApproachTarget(TARGET, "deepslate_iron_ore", "getto").resourceQuery());
        assertEquals("gravel", new ResourceApproachTarget(TARGET, "gravel", "gettownodes").resourceQuery());
        assertThrows(IllegalArgumentException.class, () -> new ResourceApproachTarget(TARGET, "air", "getto"));
        assertThrows(IllegalArgumentException.class, () -> new ResourceApproachTarget(TARGET, "dirt", "getto"));
    }

    @Test void leavesNormalMiningProgramsIntactWhilePreservingTheApproachFields() {
        var normal = NativeCommandPrograms.breakBlockFromCurrentPosition(TARGET, Vec3d.ofCenter(TARGET), "ordinary iron collection");
        var request = new ResourceApproachTarget(TARGET, "iron_ore", "getto");
        var approach = request.approachProgram(normal);
        var fields = approach.getAsJsonArray("actions").get(0).getAsJsonObject().getAsJsonObject("fields");
        assertTrue(fields.get("stop_before_attack").getAsBoolean());
        assertTrue(fields.get("mining_approach_arrived").getAsBoolean());
        assertEquals(normal.getAsJsonArray("actions").get(0).getAsJsonObject().getAsJsonObject("fields").get("aim_point"), fields.get("aim_point"));
        assertFalse(normal.toString().contains("stop_before_attack"));
        assertThrows(IllegalArgumentException.class, () -> request.approachProgram(NativeCommandPrograms.breakBlock(TARGET.east(), "wrong target")));
    }

    @Test void gravelKeepsItsWaterAndPreferredStancePreparation() {
        var stance = new NativeTargeting.InteractionStance(TARGET.east().up(), TARGET, Vec3d.ofCenter(TARGET));
        var program = new ResourceApproachTarget(TARGET, "gravel", "gettownodes")
            .approachProgram(NativeCommandPrograms.breakBlock(TARGET, stance, true, "gravel"));
        var fields = program.getAsJsonArray("actions").get(0).getAsJsonObject().getAsJsonObject("fields");
        assertTrue(fields.get("require_swimming_stance").getAsBoolean());
        assertTrue(fields.get("allow_water_stance").getAsBoolean());
        assertEquals(4, fields.getAsJsonObject("preferred_stance").get("x").getAsInt());
    }
}
