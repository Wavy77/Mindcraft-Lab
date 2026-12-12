package com.wavy.andynative.replay;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

class PortalFlowDangerGateTest {
    private JsonObject gate() { return JsonParser.parseString("""
        {"concept":"FLOWDANGER","threshold":0.6,"group":"portal_flow_containment","portal_anchor":{"x":100,"y":64,"z":200}}
        """).getAsJsonObject(); }
    private JsonObject sample(double activation) {
        var data=JsonParser.parseString("""
          {"valid":true,"player_uuid":"andy","dimension":"minecraft:overworld","observation_at_ms":1000,
           "values":{"FLOWDANGER":0},"concept_observations":{"LAVA_SCENARIOS":{
             "valid":true,"observation_at_ms":1000,"sample_id":4,"seed":{"x":101,"y":64,"z":202}}}}
          """).getAsJsonObject();
        data.getAsJsonObject("values").addProperty("FLOWDANGER",activation); return data;
    }
    @Test void freshHighDangerEnablesOnlyContainmentAndRemainsLatchedUntilNewProgram() {
        var flow=new PortalFlowDangerGate(); flow.accept(sample(.6));
        assertTrue(flow.active(gate(),"andy","minecraft:overworld",1000));
        flow.accept(sample(.1));
        assertTrue(flow.active(gate(),"andy","minecraft:overworld",9000),"finish all cells despite changing perception");
        flow.reset(); assertFalse(flow.active(gate(),"andy","minecraft:overworld",1000));
        assertTrue(flow.status().get("available").getAsBoolean());
    }
    @Test void runtimeUsesTheThresholdCarriedByTheSharedProgramBuilder() {
        var flow=new PortalFlowDangerGate();flow.accept(sample(.7));var configured=gate();configured.addProperty("threshold",.8);
        assertFalse(flow.active(configured,"andy","minecraft:overworld",1000));
        assertEquals(.8,flow.status().get("threshold").getAsDouble());
    }
    @Test void lowDangerRemainsSkippedForTheWholeGroup() {
        var flow=new PortalFlowDangerGate(); flow.accept(sample(.599));
        assertFalse(flow.active(gate(),"andy","minecraft:overworld",1000));
        flow.accept(sample(.99)); assertFalse(flow.active(gate(),"andy","minecraft:overworld",1100));
        flow.reset(); assertTrue(flow.active(gate(),"andy","minecraft:overworld",1100));
    }
    @Test void staleMalformedForeignAndUnknownEvidenceCannotEnableContainment() {
        for(int scenario=0;scenario<7;scenario++) {
            var flow=new PortalFlowDangerGate(); var data=sample(.99);
            var scene=data.getAsJsonObject("concept_observations").getAsJsonObject("LAVA_SCENARIOS");
            if(scenario==0) scene.addProperty("valid",false);
            if(scenario==1) scene.addProperty("observation_at_ms",-1000);
            if(scenario==2) data.addProperty("player_uuid","someone_else");
            if(scenario==3) data.addProperty("dimension","minecraft:the_nether");
            if(scenario==4) scene.getAsJsonObject("seed").addProperty("x",120);
            if(scenario==5) data.getAsJsonObject("values").addProperty("FLOWDANGER",Double.NaN);
            if(scenario==6) data.remove("concept_observations");
            flow.accept(data); assertFalse(flow.active(gate(),"andy","minecraft:overworld",1000),"scenario "+scenario);
            assertFalse(flow.status().get("available").getAsBoolean());
        }
        var absent=new PortalFlowDangerGate(); assertFalse(absent.active(gate(),"andy","minecraft:overworld",1000));
    }
    @Test void replayLoadClearsOnlyItsLatchedDecisionAndNoOtherConceptCanTriggerIt() {
        var replay=new MotorProgramReplay(); replay.acceptConceptObservation(sample(.9));
        var program=new JsonObject();program.addProperty("schema","motor_program_v1");
        program.add("actions",new com.google.gson.JsonArray());replay.load(program);
        assertTrue(replay.status().getAsJsonObject("portal_flow_containment").entrySet().isEmpty());
        var flow=new PortalFlowDangerGate();flow.accept(sample(1));var wrong=gate();wrong.addProperty("concept","ISOLATED");
        assertThrows(IllegalArgumentException.class,()->flow.active(wrong,"andy","minecraft:overworld",1000));
    }
}
