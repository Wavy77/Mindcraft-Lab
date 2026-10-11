package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

final class NativeWaterSafetyControllerTest {
    @Test
    void takesOverBeforeDrowningAndStaysActiveUntilAndyCanBreathe() {
        assertFalse(NativeWaterSafetyController.shouldTakeOver(true, 280, false));
        assertFalse(NativeWaterSafetyController.shouldTakeOver(true, 31, false));
        assertTrue(NativeWaterSafetyController.shouldTakeOver(true, 30, false));
        assertTrue(NativeWaterSafetyController.shouldTakeOver(true, 280, true));
        assertTrue(NativeWaterSafetyController.shouldTakeOver(false, 20, true));
        assertFalse(NativeWaterSafetyController.shouldTakeOver(false, 299, true));
    }

    @Test
    void managedDiveKeepsEmergencyFallbackButDoesNotPreemptPlannedRetreat() {
        assertFalse(NativeWaterSafetyController.shouldTakeOver(true, 31, false, true));
        assertTrue(NativeWaterSafetyController.shouldTakeOver(true, 30, false, true));
        assertTrue(NativeWaterSafetyController.shouldTakeOver(true, 280, false, false));
        assertFalse(NativeWaterSafetyController.shouldTakeOver(false, 0, false, true));
    }
    @Test void futureTasksReceiveGraceWithoutRegistrationAndConservativeContextsExplicitlyOptOut() {
        var safety = new NativeWaterSafetyController(new com.wavy.andynative.planner.NativeMotorPlanner(), null);
        assertTrue(safety.status().get("task_managed_dive").getAsBoolean());
        assertEquals(30, safety.status().get("takeover_air").getAsInt());
        safety.setConservativeBreathing(true);
        assertFalse(safety.status().get("task_managed_dive").getAsBoolean());
        assertEquals(280, safety.status().get("takeover_air").getAsInt());
        safety.setConservativeBreathing(false);
        assertEquals(30, safety.status().get("takeover_air").getAsInt());
    }
    @Test void pendingEmergencySearchAlreadySwimsUpWithoutContinuingTheResourceAction() {
        var keys = NativeWaterSafetyController.emergencyBuoyancy();
        assertTrue(keys.jump());
        assertFalse(keys.forward()); assertFalse(keys.attack()); assertFalse(keys.use());
    }
}
