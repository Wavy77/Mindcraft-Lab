package com.wavy.andynative.hud;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.protocol.ProtocolEnvelope;
import org.junit.jupiter.api.Test;

class OperatorBodyTelemetryTest {
    @Test
    void exposesFreshBodyTelemetryAndFailsOfflineWhenStale() {
        OperatorBodyTelemetry telemetry = new OperatorBodyTelemetry();
        JsonObject motor = new JsonObject();
        motor.addProperty("forward", true);
        motor.addProperty("attack", true);
        motor.addProperty("hotbar_slot", 5);
        JsonObject payload = new JsonObject();
        payload.addProperty("motor_source", "TELEOP");
        payload.addProperty("hotbar_slot", 5);
        payload.add("motor", motor);
        ProtocolEnvelope envelope = ProtocolEnvelope.create(1L, "state.telemetry", payload);
        long received = 10_000L;

        telemetry.accept(envelope, received);
        MotorHudState fresh = telemetry.snapshot(true, received + 1L);
        assertTrue(fresh.connected());
        assertEquals(MotorSource.TELEOP, fresh.source());
        assertTrue(fresh.motor().forward());
        assertTrue(fresh.motor().attack());
        assertEquals(5, fresh.selectedHotbarSlot());

        MotorHudState stale = telemetry.snapshot(true, received + OperatorBodyTelemetry.STALE_AFTER_NANOS + 1L);
        assertFalse(stale.connected());
        assertEquals(MotorSource.NEUTRAL, stale.source());
    }
}
