package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

final class PickupArrivalRecoveryTest {
    private static JsonObject route(String implementation,String state) {
        var o=new JsonObject(); o.addProperty("implementation",implementation); o.addProperty("state",state); return o;
    }
    @Test void startsOnlyAfterConceptSuccessAndStopsBeforeAnotherInputOnInventoryGain() {
        var recovery=new PickupArrivalRecovery(); var inputs=new AtomicInteger(); var stops=new AtomicInteger();
        java.util.function.BooleanSupplier drive=() -> { inputs.incrementAndGet(); return true; };
        assertFalse(recovery.tick(route("concept_grow","running"),false,drive,stops::incrementAndGet));
        assertFalse(recovery.tick(route("native_voxel_astar_v1","succeeded"),false,drive,stops::incrementAndGet));
        assertEquals(0,inputs.get());
        assertTrue(recovery.tick(route("concept_grow","succeeded"),false,drive,stops::incrementAndGet));
        // Direct pursuit cancels the completed route; recovery must keep owning its short pursuit.
        assertTrue(recovery.tick(route("concept_grow","cancelled"),false,drive,stops::incrementAndGet));
        assertFalse(recovery.tick(route("concept_grow","cancelled"),true,drive,stops::incrementAndGet));
        assertEquals(2,inputs.get()); assertEquals(1,stops.get());
    }
    @Test void exhaustedRecoveryDoesNotRestartUntilTheCallerStartsANewPickupRoute() {
        var recovery=new PickupArrivalRecovery(); var success=route("concept_grow","succeeded");
        assertFalse(recovery.tick(success,false,() -> false,() -> {}));
        assertFalse(recovery.tick(success,false,() -> fail("must not pursue again"),() -> {}));
        recovery.reset();
        assertTrue(recovery.tick(success,false,() -> true,() -> {}));
    }
}
