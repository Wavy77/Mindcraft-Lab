package com.wavy.andynative.replay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class SourceFluidObservationTest {
    @Test
    void separatesFlowingLavaFromAStillLavaSource() {
        SourceFluidObservation flowing = SourceFluidObservation.classify("lava", "lava", false);
        SourceFluidObservation source = SourceFluidObservation.classify("minecraft:lava", "lava", true);

        assertEquals(SourceFluidObservation.Kind.FLOWING_EXPECTED_FLUID, flowing.kind());
        assertFalse(flowing.validSource());
        assertEquals(SourceFluidObservation.Kind.VALID_SOURCE, source.kind());
        assertTrue(source.validSource());
    }

    @Test
    void reportsEnvironmentalMismatchWithoutEncodingTerminalFailure() {
        assertEquals(
            SourceFluidObservation.Kind.NO_FLUID,
            SourceFluidObservation.classify("lava", "", false).kind()
        );
        assertEquals(
            SourceFluidObservation.Kind.DIFFERENT_FLUID,
            SourceFluidObservation.classify("lava", "water", true).kind()
        );
    }

    @Test
    void coordinatorRetriesOrFallsBackBeforeDeclaringExhaustion() {
        SourceFluidObservation flowing = SourceFluidObservation.classify("lava", "lava", false);

        assertEquals(
            SourceFluidCoordinatorPolicy.Decision.WAIT,
            SourceFluidCoordinatorPolicy.decide(flowing, true, false, false)
        );
        assertEquals(
            SourceFluidCoordinatorPolicy.Decision.USE_FALLBACK,
            SourceFluidCoordinatorPolicy.decide(flowing, true, true, false)
        );
        assertEquals(
            SourceFluidCoordinatorPolicy.Decision.FAIL_EXHAUSTED,
            SourceFluidCoordinatorPolicy.decide(flowing, true, false, true)
        );
    }
}
