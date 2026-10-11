package com.wavy.andynative.concept;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class StarterStoneConceptTest {
    private static final BlockPos FEET = new BlockPos(0, 64, 0);

    @Test
    void actualReachedStoneSatisfiesTheConcept() {
        BlockPos stone = FEET.down();
        var assessment = StarterStoneConcept.assess(
            FEET,
            List.of(observation(stone, "stone", true, false, true)),
            Set.of(stone)
        );

        assertEquals(StarterStoneConcept.Status.SATISFIED, assessment.status());
        assertEquals(StarterStoneConcept.Situation.AT_WORKSITE, assessment.situation());
        assertNull(assessment.probeTarget());
    }

    @Test
    void visibleStoneStillRequiresAGroundedWorkingStance() {
        BlockPos stone = FEET.add(2, 0, 0);
        var assessment = StarterStoneConcept.assess(
            FEET,
            List.of(observation(stone, "minecraft:stone", true, false, true)),
            Set.of()
        );

        assertEquals(StarterStoneConcept.Status.UNSATISFIED, assessment.status());
        assertEquals(StarterStoneConcept.Situation.STONE_VISIBLE, assessment.situation());
        assertEquals(List.of(stone), assessment.stoneTargets());
    }

    @Test
    void ordinaryOverburdenRequestsOnlyTheNextSupportBlock() {
        BlockPos dirt = FEET.down();
        var assessment = StarterStoneConcept.assess(
            FEET,
            List.of(observation(dirt, "dirt", true, false, true)),
            Set.of()
        );

        assertEquals(StarterStoneConcept.Status.UNSATISFIED, assessment.status());
        assertEquals(StarterStoneConcept.Situation.SURFACE_OVERBURDEN, assessment.situation());
        assertEquals(dirt, assessment.probeTarget());
    }

    @Test
    void baseStoneInclusionsAreCuesRatherThanCompletion() {
        BlockPos andesite = FEET.down();
        var assessment = StarterStoneConcept.assess(
            FEET,
            List.of(observation(andesite, "andesite", true, false, true)),
            Set.of()
        );

        assertEquals(StarterStoneConcept.Status.UNSATISFIED, assessment.status());
        assertEquals(StarterStoneConcept.Situation.GEOLOGY_CUE_VISIBLE, assessment.situation());
        assertEquals(andesite, assessment.probeTarget());
    }

    @Test
    void fluidOrUnbreakableSupportCannotBecomeAProbeAction() {
        BlockPos water = FEET.down();
        var assessment = StarterStoneConcept.assess(
            FEET,
            List.of(observation(water, "water", true, true, false)),
            Set.of()
        );

        assertEquals(StarterStoneConcept.Status.UNSATISFIED, assessment.status());
        assertEquals(StarterStoneConcept.Situation.UNSAFE_COLUMN, assessment.situation());
        assertNull(assessment.probeTarget());
    }

    private static StarterStoneConcept.Observation observation(
        BlockPos position,
        String block,
        boolean exposed,
        boolean fluid,
        boolean safeToBreak
    ) {
        return new StarterStoneConcept.Observation(position, block, exposed, fluid, safeToBreak);
    }
}
