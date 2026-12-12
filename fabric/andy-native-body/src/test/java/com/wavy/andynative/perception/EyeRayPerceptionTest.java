package com.wavy.andynative.perception;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import java.util.LinkedHashMap;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

public class EyeRayPerceptionTest {
    public static final ViewPose POSE=new ViewPose(new Vec3d(.5,64.62,.5),0,0,90,1,1.62);
    public static class Field implements EyeRayPerception.Field {
        public final java.util.Map<BlockPos,String> blocks=new LinkedHashMap<>();
        public boolean unknown;
        public boolean known(BlockPos p) { return !unknown; }
        public JsonObject hit(Vec3d eye,Vec3d end) {
            JsonObject closest=null;double distance=Double.POSITIVE_INFINITY;
            for(var entry:blocks.entrySet()) {
                var point=new Box(entry.getKey()).raycast(eye,end).orElse(null);if(point==null) continue;
                double d=point.distanceTo(eye);if(d>=distance)continue;distance=d;
                closest=EyeRayPerception.coordinate(entry.getKey());closest.addProperty("block",entry.getValue());
                closest.addProperty("distance",d);closest.addProperty("blocking",true);closest.addProperty("geological",entry.getValue().endsWith("stone"));
                closest.addProperty("fluid","empty");closest.addProperty("source_fluid",false);
                closest.addProperty("face","north");closest.add("hit",EyeRayPerception.vector(point));
            }
            return closest;
        }
    }
    public static Field tree() {
        var field=new Field();field.blocks.put(new BlockPos(0,64,4),"minecraft:oak_log");
        field.blocks.put(new BlockPos(0,65,4),"minecraft:oak_leaves");return field;
    }
    @Test void liveAndDiffuserViewsShareRaysHitsAndMeasuredFeatures() {
        var live=EyeRayPerception.sample(tree(),POSE,false);var virtual=EyeRayPerception.sample(tree(),POSE,true);
        for(String key:java.util.List.of("rays","blocks","features","coverage","eye","yaw","pitch"))
            assertEquals(live.get(key),virtual.get(key),key);
        assertEquals(49,live.get("ray_count").getAsInt());
        assertEquals(.65,live.getAsJsonObject("features").get("log").getAsDouble());
        assertEquals(.65,live.getAsJsonObject("features").get("leaves").getAsDouble());
        var away=EyeRayPerception.sample(tree(),new ViewPose(POSE.eye(),180,0,90,1,1.62),true);
        assertEquals(0,away.getAsJsonObject("features").get("log").getAsDouble());
        assertEquals(0,away.getAsJsonObject("features").get("leaves").getAsDouble());
    }
    @Test void occlusionAndUnknownRaysCannotCreateTreeEvidence() {
        var field=tree();
        for(int x=-8;x<=8;x++)for(int y=55;y<=75;y++)field.blocks.put(new BlockPos(x,y,2),"minecraft:stone");
        var blocked=EyeRayPerception.sample(field,POSE,true);
        assertEquals(0,blocked.getAsJsonObject("features").get("log").getAsDouble());
        assertEquals(0,blocked.getAsJsonObject("features").get("leaves").getAsDouble());
        field.unknown=true;var unknown=EyeRayPerception.sample(field,POSE,true);
        assertEquals(0,unknown.get("coverage").getAsDouble());assertTrue(unknown.getAsJsonArray("blocks").isEmpty());
    }
    @Test void fingerprintsIgnoreSamplingTimeButRetainGeometryAndViewingPose() {
        var sample=EyeRayPerception.sample(tree(),POSE,true);var copy=sample.deepCopy();
        copy.addProperty("observed_at_ms",0);copy.addProperty("sampling_elapsed_us",99999);copy.addProperty("sample_id",54);
        assertEquals(EyeRayPerception.fingerprint(sample),EyeRayPerception.fingerprint(copy));
        copy.addProperty("yaw",180);assertNotEquals(EyeRayPerception.fingerprint(sample),EyeRayPerception.fingerprint(copy));
    }
}
