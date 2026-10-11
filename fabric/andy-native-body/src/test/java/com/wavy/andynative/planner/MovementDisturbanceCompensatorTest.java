package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class MovementDisturbanceCompensatorTest {
    @Test
    void stableProgressDoesNotActivateCompensation() {
        MovementDisturbanceCompensator controller = new MovementDisturbanceCompensator();

        assertFalse(controller.update(0.30, 0.04, true, false, false, true, true).active());
        assertFalse(controller.update(0.17, 0.01, false, true, false, true, true).active());
        assertFalse(controller.update(0.16, 0.00, false, true, false, true, true).active());
    }

    @Test
    void repeatedPostReleaseRegressionActivatesWaterThrust() {
        MovementDisturbanceCompensator controller = new MovementDisturbanceCompensator();

        controller.update(0.25, 0.03, true, false, false, true, true);
        controller.update(0.17, 0.00, false, true, false, true, true);
        var firstRegression = controller.update(0.20, -0.01, true, false, false, true, true);
        assertFalse(firstRegression.active());

        controller.update(0.17, 0.00, false, true, false, true, true);
        var secondRegression = controller.update(0.20, -0.01, true, false, false, true, true);
        assertTrue(secondRegression.active());
        assertTrue(secondRegression.maintainCorrection());
        assertTrue(secondRegression.useWaterThrust());
    }

    @Test
    void activeCompensationMaintainsCorrectionAgainstInsideRadiusDrift() {
        MovementDisturbanceCompensator controller = activatedController();

        var decision = controller.update(0.17, -0.01, false, true, false, true, true);

        assertTrue(decision.active());
        assertTrue(decision.maintainCorrection());
        assertTrue(decision.useWaterThrust());
    }

    @Test
    void compensationStopsWhenTheSkillGoalIsSatisfied() {
        MovementDisturbanceCompensator controller = activatedController();

        var decision = controller.update(0.16, 0.00, false, true, true, true, true);

        assertFalse(decision.active());
        assertFalse(decision.maintainCorrection());
        assertFalse(decision.useWaterThrust());
        assertFalse(controller.active());
    }

    @Test
    void activeDisturbanceDoesNotForceWaterThrustWhenCapabilityIsDisabled() {
        MovementDisturbanceCompensator controller = activatedController();

        var decision = controller.update(0.20, -0.01, true, false, false, true, false);

        assertTrue(decision.active());
        assertTrue(decision.maintainCorrection());
        assertFalse(decision.useWaterThrust());
    }

    private static MovementDisturbanceCompensator activatedController() {
        MovementDisturbanceCompensator controller = new MovementDisturbanceCompensator();
        controller.update(0.25, 0.03, true, false, false, true, true);
        controller.update(0.17, 0.00, false, true, false, true, true);
        controller.update(0.20, -0.01, true, false, false, true, true);
        controller.update(0.17, 0.00, false, true, false, true, true);
        controller.update(0.20, -0.01, true, false, false, true, true);
        return controller;
    }
}
