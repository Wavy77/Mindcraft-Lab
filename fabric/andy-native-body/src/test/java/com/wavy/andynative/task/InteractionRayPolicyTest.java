package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import net.minecraft.world.RaycastContext;
import org.junit.jupiter.api.Test;

final class InteractionRayPolicyTest {
    @Test
    void blockActionsIgnoreFluidsAndMayClearOrdinaryTerrain() {
        assertEquals(RaycastContext.FluidHandling.NONE, InteractionRayPolicy.BLOCK.fluidHandling());
        assertTrue(InteractionRayPolicy.BLOCK.permitsObstructionClearing());
    }

    @Test
    void sourceFluidActionsSeeOnlySourcesAndNeverMineBehindThem() {
        assertEquals(
            RaycastContext.FluidHandling.SOURCE_ONLY,
            InteractionRayPolicy.SOURCE_FLUID.fluidHandling()
        );
        assertFalse(InteractionRayPolicy.SOURCE_FLUID.permitsObstructionClearing());
        assertEquals("source_fluid", InteractionRayPolicy.SOURCE_FLUID.protocolName());
    }
}
