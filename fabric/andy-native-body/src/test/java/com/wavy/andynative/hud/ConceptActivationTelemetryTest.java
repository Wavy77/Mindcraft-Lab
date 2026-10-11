package com.wavy.andynative.hud;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.protocol.ProtocolEnvelope;
import org.junit.jupiter.api.Test;

class ConceptActivationTelemetryTest {
    @Test void lavaExpiresIndependentlyAndMalformedLavaKeepsOtherMetersAvailable() {
        var telemetry = new ConceptActivationTelemetry();
        var data = payload();
        data.getAsJsonObject("values").addProperty("LAVA_POOL", .9);
        JsonObject observations = new JsonObject(), lava = new JsonObject();
        lava.addProperty("valid", true); lava.addProperty("observation_at_ms", 500);
        observations.add("LAVA_POOL", lava); data.add("concept_observations", observations);
        telemetry.accept(envelope(data), 100, 1000);
        var state = telemetry.snapshot(true, 101);
        assertTrue(state.available()); assertTrue(state.lavaFresh(101)); assertEquals(.9, state.lavaPool());
        assertFalse(state.lavaFresh(1_000_000_101L)); assertTrue(state.available());
        lava.addProperty("observation_at_ms", -10000);
        telemetry.accept(envelope(data), 200, 1000);
        assertTrue(telemetry.snapshot(true, 201).available()); assertFalse(telemetry.snapshot(true, 201).lavaAvailable());
        observations.addProperty("LAVA_POOL", "bad");
        telemetry.accept(envelope(data), 300, 1000);
        assertTrue(telemetry.snapshot(true, 301).available()); assertFalse(telemetry.snapshot(true, 301).lavaAvailable());
    }
    private JsonObject payload() {
        JsonObject result = new JsonObject(), values = new JsonObject();
        values.addProperty("SURFACE", 0.82); values.addProperty("CAVE", 0.15);
        result.add("values", values);
        result.addProperty("valid", true);
        result.addProperty("coverage", 1);
        result.addProperty("observation_at_ms", 1000);
        return result;
    }
    private ProtocolEnvelope envelope(JsonObject payload) {
        return ProtocolEnvelope.create(1, "concept.activation.telemetry", payload);
    }
    @Test void exposesAndyScoresAndExpiresWithoutAnotherCognitionMessage() {
        var telemetry = new ConceptActivationTelemetry();
        telemetry.accept(envelope(payload()), 100, 1000);
        var state = telemetry.snapshot(true, 101);
        assertTrue(state.available());
        assertEquals(0.82, state.surface());
        assertEquals(0.15, state.cave());
        assertFalse(telemetry.snapshot(false, 101).available());
        assertFalse(telemetry.snapshot(true, 100 + ConceptActivationTelemetry.STALE_NANOS + 1).available());
    }
    @Test void repeatedOldObservationCannotRefreshItsLifetime() {
        var telemetry = new ConceptActivationTelemetry();
        telemetry.accept(envelope(payload()), 100, 2400);
        assertTrue(telemetry.snapshot(true, 101).available());
        assertFalse(telemetry.snapshot(true, 100_000_101).available());
        telemetry.accept(envelope(payload()), 200_000_000, 2600);
        assertFalse(telemetry.snapshot(true, 200_000_001).available());
    }
    @Test void invalidMalformedAndNonfiniteMessagesFailUnavailable() {
        var telemetry = new ConceptActivationTelemetry();
        telemetry.accept(envelope(payload()), 100, 1000);
        var invalid = payload(); invalid.addProperty("valid", false);
        telemetry.accept(envelope(invalid), 101, 1001);
        assertFalse(telemetry.snapshot(true, 102).available());
        telemetry.accept(envelope(new JsonObject()), 103, 1001);
        assertFalse(telemetry.snapshot(true, 104).available());
        invalid = payload(); invalid.getAsJsonObject("values").addProperty("SURFACE", Double.NaN);
        telemetry.accept(envelope(invalid), 105, 1001);
        assertFalse(telemetry.snapshot(true, 106).available());
    }
}
