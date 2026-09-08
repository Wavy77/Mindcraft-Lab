package com.wavy.andynative.protocol;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;

final class ProtocolEnvelopeTest {
    @Test
    void replacesNonFiniteTelemetryWithNullBeforeEncoding() {
        JsonObject planner = new JsonObject();
        planner.addProperty("route_cost", Double.POSITIVE_INFINITY);
        JsonArray samples = new JsonArray();
        samples.add(12.5);
        samples.add(Double.NaN);
        planner.add("samples", samples);
        JsonObject payload = new JsonObject();
        payload.add("planner", planner);

        String encoded = ProtocolEnvelope.create(7L, "body.state", payload).encode();
        ProtocolEnvelope decoded = ProtocolEnvelope.decode(encoded);
        JsonObject decodedPlanner = decoded.payload().getAsJsonObject("planner");

        assertFalse(encoded.contains("Infinity"));
        assertFalse(encoded.contains("NaN"));
        assertTrue(decodedPlanner.get("route_cost").isJsonNull());
        assertEquals(12.5, decodedPlanner.getAsJsonArray("samples").get(0).getAsDouble());
        assertTrue(decodedPlanner.getAsJsonArray("samples").get(1).isJsonNull());
        assertEquals(Double.POSITIVE_INFINITY, planner.get("route_cost").getAsDouble());
    }
}
