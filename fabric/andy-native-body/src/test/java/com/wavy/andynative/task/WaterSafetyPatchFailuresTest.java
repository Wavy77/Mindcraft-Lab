package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;

final class WaterSafetyPatchFailuresTest {
    @Test void prolongedTakeoverCountsOnceAndThirdDistinctTakeoverRejectsPatch() {
        var policy = new WaterSafetyPatchFailures();
        for (int i = 0; i < 100; i++) policy.observe(true, "iron-a");
        assertEquals(1, policy.count("iron-a"));
        assertEquals("", policy.consumeRejected());
        policy.observe(false, "iron-a");
        policy.observe(true, "iron-a");
        assertFalse(policy.rejected("iron-a"));
        policy.observe(false, "iron-a");
        policy.observe(true, "iron-a");
        assertTrue(policy.rejected("iron-a"));
        assertEquals("iron-a", policy.consumeRejected());
        assertEquals("", policy.consumeRejected());
        assertFalse(policy.rejected("iron-b"));
    }

    @Test void ignoresSafetyOutsideResourceTravelAndKeepsPatchCountsSeparate() {
        var policy = new WaterSafetyPatchFailures();
        policy.observe(true, "");
        policy.observe(true, "a");
        assertEquals(0, policy.count("a"));
        for (String patch : java.util.List.of("a", "b", "a", "b")) {
            policy.observe(false, patch);
            policy.observe(true, patch);
        }
        assertEquals(2, policy.count("a"));
        assertEquals(2, policy.count("b"));
        policy.reset();
        assertEquals(0, policy.count("a"));
        assertEquals(0, policy.rejectedCount());
    }

    @Test void travelPhasesShareDiveManagementAcrossResources() {
        for (String phase : java.util.List.of("approaching_mining_target", "planning_excavation_column",
            "approaching_excavation_column", "excavating_toward_resource",
            "planning_surface_column", "approaching_surface_column", "digging_resource_column")) {
            assertTrue(NativeBlockCollector.resourceTravelPhase(phase));
        }
        assertFalse(NativeBlockCollector.resourceTravelPhase("returning_to_service_anchor"));
        assertFalse(NativeBlockCollector.resourceTravelPhase("searching"));
    }
}
