package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

final class MouseCountScalerTest {
    @Test
    void matchesVanillaSensitivityCurveAtDefaultSensitivity() {
        MouseCountScaler.ScaledDelta delta = MouseCountScaler.scale(10.0, -4.0, 0.5, false, false);
        assertEquals(10.0, delta.dx(), 0.00001);
        assertEquals(-4.0, delta.dy(), 0.00001);
    }

    @Test
    void honorsBothConfiguredInversionAxes() {
        MouseCountScaler.ScaledDelta delta = MouseCountScaler.scale(2.0, 3.0, 0.5, true, true);
        assertEquals(-2.0, delta.dx(), 0.00001);
        assertEquals(-3.0, delta.dy(), 0.00001);
    }

    @Test
    void convertsDesiredDegreesBackToRawMouseCounts() {
        assertEquals(10.0, MouseCountScaler.rawCountsForDegrees(1.5, 0.5), 0.00001);
    }
}
