package com.wavy.andynative.hud;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.protocol.ProtocolEnvelope;
import org.junit.jupiter.api.Test;

class ConceptActivationTelemetryTest {
    @Test void newCatalogConceptEntersTopFourOnTheSameTelemetryInstance() {
        var telemetry=new ConceptActivationTelemetry();var data=payload();var catalog=new com.google.gson.JsonArray();var observations=new JsonObject();
        for(int i=0;i<5;i++) {
            String id="EXISTING_"+i;var d=new JsonObject();d.addProperty("id",id);d.addProperty("label",id);
            d.addProperty("kind","observational");d.addProperty("color","#88CCAA");catalog.add(d);
            data.getAsJsonObject("values").addProperty(id,.8-i*.1);
            var evidence=new JsonObject();evidence.addProperty("valid",true);evidence.addProperty("coverage",1);evidence.addProperty("observation_at_ms",1000);observations.add(id,evidence);
        }
        data.add("catalog",catalog);data.add("concept_observations",observations);telemetry.accept(envelope(data),100,1000);
        assertEquals("EXISTING_0",ConceptHudRanking.topFour(telemetry.snapshot(true,101),101).getFirst().id());
        var d=new JsonObject();d.addProperty("id","GOAL");d.addProperty("label","GOAL");d.addProperty("kind","observational");d.addProperty("color","#77EEAA");catalog.add(d);
        data.getAsJsonObject("values").addProperty("GOAL",.95);observations.add("GOAL",observations.get("EXISTING_0").deepCopy());
        telemetry.accept(envelope(data),200,1000);
        var top=ConceptHudRanking.topFour(telemetry.snapshot(true,201),201);assertEquals(4,top.size());assertEquals("GOAL",top.getFirst().id());
    }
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
    @Test void scenarioMetersUseFreshLavaEvidenceWithoutInventingMissingInputs() {
        var telemetry=new ConceptActivationTelemetry(); var data=payload();
        var observations=new JsonObject();var lava=new JsonObject();
        lava.addProperty("valid",true);lava.addProperty("observation_at_ms",1000);
        observations.add("LAVA_POOL",lava);observations.add("LAVA_SCENARIOS",lava.deepCopy());
        data.add("concept_observations",observations);data.getAsJsonObject("values").addProperty("LAVA_POOL",1);
        for(String name:java.util.List.of("SURFACEPOOL","BURIEDPOOL","OPEN","WALL","FLOWDANGER","ISOLATED"))
            data.getAsJsonObject("values").addProperty(name,.7);
        telemetry.accept(envelope(data),100,1000);
        assertEquals(6,telemetry.snapshot(true,101).lavaScenarios().size());
        assertEquals(.7,telemetry.snapshot(true,101).lavaScenarios().get("FLOWDANGER"));
        observations.getAsJsonObject("LAVA_SCENARIOS").addProperty("valid",false);
        telemetry.accept(envelope(data),200,1000);
        assertTrue(telemetry.snapshot(true,201).lavaAvailable());
        assertTrue(telemetry.snapshot(true,201).lavaScenarios().isEmpty());
    }
    @Test void catalogAcceptsUnknownFutureConceptAndExpiresEachRowIndependently() {
        var data=payload();var catalog=new com.google.gson.JsonArray();
        var definition=new JsonObject();definition.addProperty("id","FUTURE");definition.addProperty("label","Future concept");
        definition.addProperty("kind","observational");definition.addProperty("color","#123456");catalog.add(definition);
        data.add("catalog",catalog);data.getAsJsonObject("values").addProperty("FUTURE",.73);
        var observations=new JsonObject();var evidence=new JsonObject();evidence.addProperty("valid",true);
        evidence.addProperty("coverage",.5);evidence.addProperty("observation_at_ms",500);observations.add("FUTURE",evidence);
        data.add("concept_observations",observations);var telemetry=new ConceptActivationTelemetry();telemetry.accept(envelope(data),100,1000);
        var row=telemetry.snapshot(true,101).meters().get(0);assertEquals("FUTURE",row.id());assertEquals(.73,row.value());
        assertEquals(0xFF123456,row.color());assertFalse(telemetry.snapshot(true,1_000_000_101L).meters().get(0).available());
        assertEquals("FUTURE",telemetry.snapshot(false,101).meters().get(0).id());
        data.addProperty("context_valid",false);telemetry.accept(envelope(data),100,1000);assertFalse(telemetry.snapshot(true,101).available());
    }
    @Test void missingEvidenceAndNonObservationalRowsAreNotInvented() {
        var data=payload();var catalog=new com.google.gson.JsonArray();
        for(String kind:java.util.List.of("observational","motor")) {
            var d=new JsonObject();d.addProperty("id",kind.equals("motor")?"DIGDOWN":"NEW");d.addProperty("label","new");
            d.addProperty("kind",kind);d.addProperty("color","#123456");d.addProperty("evidence","LAVA_POOL");catalog.add(d);
        }
        data.add("catalog",catalog);data.getAsJsonObject("values").addProperty("NEW",1);
        var observations=new JsonObject();var unavailable=new JsonObject();unavailable.addProperty("valid",false);
        unavailable.add("observation_at_ms",com.google.gson.JsonNull.INSTANCE);unavailable.addProperty("coverage",0);
        observations.add("NEW",unavailable);data.add("concept_observations",observations);
        var telemetry=new ConceptActivationTelemetry();telemetry.accept(envelope(data),100,1000);
        assertEquals(1,telemetry.snapshot(true,101).meters().size());assertFalse(telemetry.snapshot(true,101).meters().get(0).available());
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
