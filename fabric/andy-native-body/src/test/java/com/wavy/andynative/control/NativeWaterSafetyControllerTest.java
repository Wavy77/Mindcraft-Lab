package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

final class NativeWaterSafetyControllerTest {
    @Test
    void takesOverBeforeDrowningAndStaysActiveUntilAndyCanBreathe() {
        assertFalse(NativeWaterSafetyController.shouldTakeOver(true, 281, false));
        assertTrue(NativeWaterSafetyController.shouldTakeOver(true, 280, false));
        assertTrue(NativeWaterSafetyController.shouldTakeOver(true, 280, true));
        assertTrue(NativeWaterSafetyController.shouldTakeOver(false, 20, true));
        assertFalse(NativeWaterSafetyController.shouldTakeOver(false, 299, true));
    }

    @Test
    void managedGravelDiveKeepsEmergencyFallbackButDoesNotPreemptPlannedRetreat() {
        assertFalse(NativeWaterSafetyController.shouldTakeOver(true, 61, false, true));
        assertTrue(NativeWaterSafetyController.shouldTakeOver(true, 60, false, true));
    }
}
