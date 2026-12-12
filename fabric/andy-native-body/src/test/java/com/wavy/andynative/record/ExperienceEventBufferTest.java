package com.wavy.andynative.record;
import com.google.gson.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ExperienceEventBufferTest {
    private JsonObject frame(long tick,int air,boolean submerged) {
        return JsonParser.parseString("""
          {"connected_to_world":true,"world_id":"fixture","player_uuid":"andy","dimension":"minecraft:overworld",
           "client_tick":%d,"monotonic_nanos":%d,"health":20,"air":%d,"submerged_in_water":%s,
           "x":1,"y":64,"z":1,"motor_source":"AUTONOMOUS","motor":{"forward":true,"attack":false}}
          """.formatted(tick,tick*50000000,air,submerged)).getAsJsonObject();
    }
    private long count(ExperienceEventBuffer b,String type) {
        long count=0;for(var e:b.since(0).getAsJsonArray("events"))if(type.equals(e.getAsJsonObject().get("type").getAsString()))count++;return count;
    }
    @Test void alwaysRecordsAppliedInputAndSeparatesDangerFromConfirmedBreathingRecovery() {
        var b=new ExperienceEventBuffer();b.capture(frame(1,50,true),1000);b.capture(frame(2,50,false),1050);
        assertEquals(0,count(b,"body.breathing_recovered"));
        b.capture(frame(3,80,false),1100);
        assertEquals(1,count(b,"motor.applied"));assertEquals(1,count(b,"body.low_air"));
        assertEquals(1,count(b,"body.breathing_recovered"));
        b.capture(frame(4,100,false),1150);assertEquals(1,count(b,"body.breathing_recovered"));
    }
    @Test void safetyTakeoverCanBeRememberedWithoutInventingDrowningDamage() {
        var b=new ExperienceEventBuffer();b.capture(frame(1,100,true),1000);
        var safety=JsonParser.parseString("{\"active\":true,\"detail\":\"escape\"}").getAsJsonObject();
        b.status("water_safety",safety);b.status("water_safety",safety);
        b.capture(frame(2,140,false),1050);
        assertEquals(1,count(b,"safety.changed"));assertEquals(1,count(b,"body.breathing_recovered"));
        assertEquals(0,count(b,"body.damage_observed"));
    }
    @Test void boundedReplayHasExplicitGapPaginationAndIsolatedCopies() {
        var b=new ExperienceEventBuffer();b.capture(frame(1,300,false),1000);
        for(int i=0;i<2200;i++)b.emit("fixture","test",new JsonObject());
        var batch=b.since(0);assertTrue(batch.get("gap").getAsBoolean());assertEquals(256,batch.getAsJsonArray("events").size());
        long after=batch.getAsJsonArray("events").get(255).getAsJsonObject().get("sequence").getAsLong();
        assertEquals(after+1,b.since(after).getAsJsonArray("events").get(0).getAsJsonObject().get("sequence").getAsLong());
        batch.getAsJsonArray("events").get(0).getAsJsonObject().addProperty("type","mutated");
        assertEquals("fixture",b.since(0).getAsJsonArray("events").get(0).getAsJsonObject().get("type").getAsString());
    }
    @Test void dimensionChangeDoesNotTurnOldLowAirIntoRelief() {
        var b=new ExperienceEventBuffer();b.capture(frame(1,40,true),1000);
        var other=frame(2,300,false);other.addProperty("dimension","minecraft:the_nether");b.capture(other,1050);
        assertEquals(0,count(b,"body.breathing_recovered"));assertEquals(2,count(b,"context.started"));
    }
}
