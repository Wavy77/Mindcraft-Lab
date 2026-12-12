package com.wavy.andynative.perception;
import com.google.gson.*;
import org.junit.jupiter.api.Test;
import com.wavy.andynative.perception.SensorySnapshotBuffer.Category;
import static org.junit.jupiter.api.Assertions.*;

class SensorySnapshotBufferTest {
    private JsonObject state(int id,long time) {
        return JsonParser.parseString("""
            {"connected_to_world":true,"player_uuid":"andy","dimension":"minecraft:overworld","x":1,
             "values":{"CAVE":1},"planner":{"activation":1},
             "environment_perception":{"sample_id":%d,"context_id":1,"observed_at_ms":%d,"valid":true,"coverage":0.7,
              "features":{"sky":1,"CAVE":1},"view":{"blocks":[{"x":1,"y":2,"z":3,"block":"minecraft:stone","activation":1}]}}}
            """.formatted(id,time)).getAsJsonObject();
    }
    @Test void sharesWhitelistAndNeverCopiesScoresIntoSensoryRecords() {
        var original=state(1,1000);var clean=SensorySnapshotBuffer.project(original,1000);
        assertFalse(clean.has("values"));assertFalse(clean.has("planner"));assertEquals(.7,clean.get("coverage").getAsDouble());
        var environment=clean.getAsJsonObject("environment_perception");assertFalse(environment.getAsJsonObject("features").has("CAVE"));
        assertFalse(environment.getAsJsonObject("view").getAsJsonArray("blocks").get(0).getAsJsonObject().has("activation"));
        assertTrue(original.has("values"));
    }
    @Test void sameSampleIsConsistentAndCopiesCannotMutateHistory() {
        var buffer=new SensorySnapshotBuffer();buffer.capture(state(1,1000),1000);
        var changed=state(1,1000);changed.addProperty("x",99);buffer.capture(changed,1100);
        var snapshot=buffer.latest(1200).getAsJsonObject("snapshot");assertEquals(1,snapshot.get("x").getAsInt());
        snapshot.addProperty("x",88);assertEquals(1,buffer.latest(1200).getAsJsonObject("snapshot").get("x").getAsInt());
        assertTrue(buffer.latest(3000).get("stale").getAsBoolean());assertFalse(buffer.latest(3000).get("available").getAsBoolean());
    }
    @Test void historyIsBoundedAndContextsCannotLeak() {
        var buffer=new SensorySnapshotBuffer();for(int i=0;i<30;i++)buffer.capture(state(i,1000+i*500),1000+i*500);
        assertEquals(20,buffer.history(15500).getAsJsonArray("samples").size());
        var changed=state(31,16000);changed.addProperty("dimension","minecraft:the_nether");buffer.capture(changed,16000);
        assertEquals(1,buffer.history(16000).getAsJsonArray("samples").size());
        assertEquals(0,buffer.history(30000).getAsJsonArray("samples").size());
    }

    @Test void scopedReadsReturnOnlyTheirCategoryAndPreserveFullFrame() {
        var buffer = new SensorySnapshotBuffer();
        var input = state(1, 1000);
        input.addProperty("y", 63.25);
        input.addProperty("z", 4);
        input.addProperty("velocity_x", 0.1);
        input.addProperty("velocity_y", -0.2);
        input.addProperty("velocity_z", 0);
        input.addProperty("pitch", 30);
        input.addProperty("yaw", 45);
        var view = input.getAsJsonObject("environment_perception").getAsJsonObject("view");
        view.addProperty("valid", true);
        view.addProperty("coverage", 0.25);
        view.addProperty("observed_at_ms", 1010);
        view.addProperty("ray_count", 49);
        view.add("lava_patch", new JsonObject());
        var legacy = SensorySnapshotBuffer.project(input, 1020);

        buffer.capture(input, 1020, "crawl");
        buffer.capture(input, 1200, "stand");
        var latest = buffer.latest(1250, Category.PROPRIOCEPTION);
        var body = latest.getAsJsonObject("snapshot");
        assertTrue(latest.get("available").getAsBoolean());
        assertEquals("proprioception", latest.get("category").getAsString());
        assertEquals(230, latest.get("age_ms").getAsLong());
        assertEquals("crawl", body.get("pose").getAsString());
        assertEquals(63.25, body.getAsJsonObject("position").get("y").getAsDouble());
        assertEquals(-0.2, body.getAsJsonObject("velocity").get("y").getAsDouble());
        assertEquals(30, body.get("pitch").getAsInt());
        assertEquals(45, body.get("yaw").getAsInt());
        assertFalse(body.has("environment_perception"));
        assertEquals(body, buffer.history(1250, Category.PROPRIOCEPTION).getAsJsonArray("samples").get(0));

        var visible = buffer.latest(1250, Category.EXTEROCEPTION).getAsJsonObject("snapshot");
        assertEquals(49, visible.get("ray_count").getAsInt());
        assertEquals(1010, visible.get("observed_at_ms").getAsLong());
        assertEquals(0.25, visible.get("coverage").getAsDouble());
        assertTrue(visible.has("blocks"));
        assertFalse(visible.has("lava_patch"));
        assertFalse(visible.has("position"));
        assertEquals(body.get("sample_id"), visible.get("sample_id"));
        assertEquals(body.get("context_id"), visible.get("context_id"));
        assertFalse(buffer.latest(1250).has("category"));
        assertEquals(legacy, buffer.latest(1250).getAsJsonObject("snapshot"));
        assertEquals(legacy, buffer.history(1250).getAsJsonArray("samples").get(0));
    }

    @Test void bodyAvailabilityDoesNotDependOnViewOrRecognizedPose() {
        var buffer = new SensorySnapshotBuffer();
        var input = state(1, 1000);
        for (String key : new String[]{"y", "z", "velocity_x", "velocity_y", "velocity_z", "pitch", "yaw"}) {
            input.addProperty(key, 0);
        }
        input.getAsJsonObject("environment_perception").addProperty("valid", false);
        buffer.capture(input, 1000, null);
        assertFalse(buffer.latest(1100, Category.EXTEROCEPTION).get("available").getAsBoolean());
        var body = buffer.latest(1100, Category.PROPRIOCEPTION);
        assertTrue(body.get("available").getAsBoolean());
        assertTrue(body.getAsJsonObject("snapshot").get("pose").isJsonNull());
        assertFalse(buffer.latest(2501, Category.PROPRIOCEPTION).get("available").getAsBoolean());

        input.addProperty("connected_to_world", false);
        buffer.capture(input, 1500, null);
        assertFalse(buffer.latest(1500, Category.PROPRIOCEPTION).get("available").getAsBoolean());
        assertEquals(1, buffer.history(1500, Category.PROPRIOCEPTION).getAsJsonArray("samples").size());
    }

    @Test void terrainUsesIndependentRawSamplesAndClearsOnContextReset() {
        var buffer = new SensorySnapshotBuffer();
        var category = Category.parse("terrain_rays");
        buffer.capture(state(1, 1000), 1000);
        assertTrue(buffer.latest(1000, category).get("snapshot").isJsonNull());
        var terrain = JsonParser.parseString("""
            {"schema":"andy_terrain_rays_v1","sample_id":1,"observed_at_ms":1010,"valid":true,
             "rays":[{"dx":0,"dz":0,"type":"block","block":"minecraft:stone","hit_y":64,"clearance":2}]}
            """).getAsJsonObject();
        buffer.captureTerrain(terrain);
        terrain.addProperty("sample_id", 2);
        terrain.addProperty("observed_at_ms", 1110);
        buffer.captureTerrain(terrain);

        var latest = buffer.latest(1150, category);
        assertTrue(latest.get("available").getAsBoolean());
        assertEquals(40, latest.get("age_ms").getAsInt());
        assertEquals("terrain_rays", latest.get("category").getAsString());
        var sample = latest.getAsJsonObject("snapshot");
        assertEquals(2, sample.get("sample_id").getAsInt());
        var hit = sample.getAsJsonArray("rays").get(0).getAsJsonObject();
        assertEquals(64, hit.get("hit_y").getAsInt());
        assertFalse(hit.has("clearance"));
        hit.remove("block");
        var history = buffer.history(1150, category).getAsJsonArray("samples");
        assertEquals(2, history.size());
        assertTrue(history.get(1).getAsJsonObject().getAsJsonArray("rays").get(0).getAsJsonObject().has("block"));
        assertEquals(1, buffer.history(1150).getAsJsonArray("samples").size());
        buffer.clearTerrain();
        assertTrue(buffer.latest(1150, category).get("snapshot").isJsonNull());
    }
}
