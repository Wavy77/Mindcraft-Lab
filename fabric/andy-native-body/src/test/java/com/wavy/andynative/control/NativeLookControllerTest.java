package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertEquals;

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
}
