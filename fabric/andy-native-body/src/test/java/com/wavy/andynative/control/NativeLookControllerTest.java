package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

final class NativeLookControllerTest {
    @Test
    void crossesPositiveYawBoundaryByTheTwoDegreeShortestPath() {
        assertEquals(2.0, NativeLookController.shortestYawError(-179.0, 179.0), 0.00001);
    }

    @Test
    void crossesNegativeYawBoundaryByTheTwoDegreeShortestPath() {
        assertEquals(-2.0, NativeLookController.shortestYawError(179.0, -179.0), 0.00001);
    }

    @Test
    void preservesOrdinarySignedTurnDirection() {
        assertEquals(-90.0, NativeLookController.shortestYawError(-120.0, -30.0), 0.00001);
        assertEquals(90.0, NativeLookController.shortestYawError(60.0, -30.0), 0.00001);
    }

    @Test
    void capsLargeYawTurnsAtFifteenDegreesPerTick() {
        assertEquals(15.0, NativeLookController.limitedYawStep(120.0), 0.00001);
        assertEquals(-15.0, NativeLookController.limitedYawStep(-120.0), 0.00001);
    }

    @Test
    void preservesSmallYawCorrectionsForPreciseAlignment() {
        assertEquals(7.25, NativeLookController.limitedYawStep(7.25), 0.00001);
        assertEquals(-2.0, NativeLookController.limitedYawStep(-2.0), 0.00001);
    }

    @Test
    void capsLargePitchAdjustmentsAtTenDegreesPerTick() {
        assertEquals(10.0, NativeLookController.limitedPitchStep(70.0), 0.00001);
        assertEquals(-10.0, NativeLookController.limitedPitchStep(-70.0), 0.00001);
    }

    @Test
    void preservesSmallPitchCorrectionsForPreciseRaycasts() {
        assertEquals(6.5, NativeLookController.limitedPitchStep(6.5), 0.00001);
        assertEquals(-1.5, NativeLookController.limitedPitchStep(-1.5), 0.00001);
    }

    @Test
    void fastVerticalPitchReversesInFourTicksInBothDirectionsWithoutOvershoot() {
        double rate = NativeLookController.FAST_VERTICAL_PITCH_DEGREES_PER_TICK;
        assertEquals(45.0, rate);
        for (double target : new double[] { -90.0, 90.0 }) {
            double current = -target;
            for (int tick = 0; tick < 4; tick++) {
                current += NativeLookController.limitedPitchStep(target - current, rate);
            }
            assertEquals(target, current, 0.00001);
            assertEquals(0.0, NativeLookController.limitedPitchStep(target - current, rate), 0.00001);
        }
        assertEquals(2.25, NativeLookController.limitedPitchStep(2.25, rate), 0.00001);
        assertEquals(-1.5, NativeLookController.limitedPitchStep(-1.5, rate), 0.00001);
        assertEquals(10.0, NativeLookController.limitedPitchStep(180.0), 0.00001);
        assertEquals(15.0, NativeLookController.limitedYawStep(180.0), 0.00001);
    }

    @Test
    void fasterPitchStillProducesRequestedDegreesWithSensitivityAndInversion() {
        double rate = NativeLookController.FAST_VERTICAL_PITCH_DEGREES_PER_TICK;
        for (double sensitivity : new double[] { 0.0, 0.5, 1.0 }) {
            for (boolean inverted : new boolean[] { false, true }) {
                for (double error : new double[] { -180.0, 180.0, 1.5 }) {
                    double degrees = NativeLookController.limitedPitchStep(error, rate);
                    double counts = MouseCountScaler.rawCountsForDegrees(degrees, sensitivity, inverted);
                    var scaled = MouseCountScaler.scale(0, counts, sensitivity, false, inverted);
                    assertEquals(degrees, scaled.dy() * 0.15, 0.00001);
                }
            }
        }
    }

    @Test
    void rejectsInvalidCustomPitchLimits() {
        for (double invalid : new double[] { 0, -1, Double.NaN, Double.POSITIVE_INFINITY }) {
            assertThrows(IllegalArgumentException.class, () -> NativeLookController.limitedPitchStep(90, invalid));
        }
    }
}
