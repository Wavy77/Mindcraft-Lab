package com.wavy.andynative.hud;
import com.google.gson.*;
import com.wavy.andynative.protocol.ProtocolEnvelope;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class InternalConceptHudTest {
    @Test void internalRowsKeepOwnColumnAndFreshnessWhenEnvironmentalPerceptionIsUnavailable() {
        var data=JsonParser.parseString("""
          {"values":{"FEAR":0.9,"CAVE":0.4},"valid":false,"catalog":[
           {"id":"FEAR","label":"FEAR","kind":"observational","group":"internal","evidence":"experience","color":"#EF6B73"},
           {"id":"CAVE","label":"CAVE","kind":"observational","color":"#B09BDF"}],
           "concept_observations":{"FEAR":{"valid":true,"coverage":1,"observation_at_ms":1000},
           "CAVE":{"valid":false,"coverage":0,"observation_at_ms":1000}}}
          """).getAsJsonObject();
        var telemetry=new ConceptActivationTelemetry();telemetry.accept(ProtocolEnvelope.create(1,"concept.activation.telemetry",data),100,1000);
        var state=telemetry.snapshot(true,101);var columns=ConceptHudLayout.columns(state.meters(),20);
        assertEquals(2,columns.size());assertEquals("observed",columns.get(0).group());assertEquals("internal",columns.get(1).group());
        assertFalse(columns.get(0).meters().get(0).available());assertTrue(columns.get(1).meters().get(0).available());
        assertEquals(.9,columns.get(1).meters().get(0).value());
        assertFalse(telemetry.snapshot(true,1_500_000_101L).meters().get(0).available());
        assertEquals("internal",telemetry.snapshot(false,102).meters().get(0).group());
    }
}
