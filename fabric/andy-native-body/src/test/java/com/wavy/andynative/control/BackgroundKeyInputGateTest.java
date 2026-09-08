package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class BackgroundKeyInputGateTest {
    @Test
    void permitsHeldBodyWorldInputWhenPhysicalCursorIsUnlocked() {
        assertTrue(BackgroundKeyInputGate.effectiveCursorLocked(false, true));
    }

    @Test
    void preservesOrdinaryVanillaCursorLockBehaviorWithoutBodyWorldInput() {
        assertTrue(BackgroundKeyInputGate.effectiveCursorLocked(true, false));
        assertFalse(BackgroundKeyInputGate.effectiveCursorLocked(false, false));
    }
}
