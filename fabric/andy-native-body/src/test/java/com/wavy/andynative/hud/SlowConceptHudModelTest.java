package com.wavy.andynative.hud;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

final class SlowConceptHudModelTest {
    @Test void onlyTheCurrentExplorerDrivesLightsAndAllConceptsCanCoactivate() {
        var snapshot=JsonParser.parseString("""
            {"concept_names":["SURFACE","GOINGUP","FUTURE_CONCEPT","CAVE"],"motor_names":["RUN","ASCENDING"],
             "steps":[{"concepts":{"CAVE":{"activation":1},"GOINGUP":{"activation":1}}}],
             "exploration":{"event":"concept_observed","motor":"ASCENDING","held":["W","SPRINT","JUMP"],
               "assessment":{"concepts":{"SURFACE":{"activation":0.8,"charged_cost":0},
                 "GOINGUP":{"activation":0.11,"charged_cost":0.03,"dominant":true},
                 "FUTURE_CONCEPT":{"activation":0.7,"charged_cost":0}}}}}
            """).getAsJsonObject();
        var model=SlowConceptHudModel.read(snapshot);
        assertEquals("ASCENDING",model.motor()); assertEquals("W + SPRINT + JUMP",model.held());
        assertEquals(0.11,model.concepts().stream().filter(c -> c.name().equals("GOINGUP")).findFirst().orElseThrow().activation());
        assertEquals(0,model.concepts().stream().filter(c -> c.name().equals("CAVE")).findFirst().orElseThrow().activation());
        assertEquals(3,model.concepts().stream().filter(c -> c.activation()>0).count());
        snapshot.remove("exploration");
        var finished=SlowConceptHudModel.read(snapshot);
        assertEquals("NONE",finished.motor()); assertTrue(finished.concepts().stream().allMatch(c -> c.activation()==0));
    }
    @Test void anUnwiredMotorIsVisibleAsUnavailableWithoutBeingAdvertisedAsExecuted() {
        var snapshot=JsonParser.parseString("""
            {"concept_names":["TUNNELING"],"motor_names":["RUN"],
             "exploration":{"motor":"DIG_STAIR_UP","motor_available":false,"event":"proposal_rejected"}}
            """).getAsJsonObject();
        var model=SlowConceptHudModel.read(snapshot);
        assertTrue(model.motors().contains("DIG_STAIR_UP")); assertFalse(model.available());
        assertEquals("proposal_rejected",model.event());
    }
}
