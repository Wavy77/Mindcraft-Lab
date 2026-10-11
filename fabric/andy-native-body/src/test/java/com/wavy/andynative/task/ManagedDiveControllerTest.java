package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

final class ManagedDiveControllerTest {
    @Test
    void retreatBudgetIsDistanceAwareAndResourceNeutral() {
        assertEquals(80, ManagedDiveController.retreatAirThreshold(0));
        assertEquals(130, ManagedDiveController.retreatAirThreshold(5));
        assertEquals(260, ManagedDiveController.retreatAirThreshold(100));
    }
}
