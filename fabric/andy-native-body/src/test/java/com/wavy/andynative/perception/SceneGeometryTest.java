package com.wavy.andynative.perception;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;

class SceneGeometryTest {
    static class Field extends EyeRayPerceptionTest.Field {
        double top=64;
        @Override public JsonObject hit(Vec3d eye,Vec3d end) {
            var hit=super.hit(eye,end);if(hit==null)return null;
            var b=new JsonObject();double x=hit.get("x").getAsDouble(),y=hit.get("y").getAsDouble(),z=hit.get("z").getAsDouble();
            b.addProperty("min_x",x);b.addProperty("min_y",y);b.addProperty("min_z",z);
            b.addProperty("max_x",x+1);b.addProperty("max_y",Math.min(y+1,top));b.addProperty("max_z",z+1);
            var boxes=new JsonArray();boxes.add(b);hit.add("collision_boxes",boxes);return hit;
        }
    }
    private static ViewPose pose(float pitch){return new ViewPose(new Vec3d(.5,65.62,.5),0,pitch,90,1,1.62);}
    private static Field floor(){var f=new Field();for(int x=-3;x<=3;x++)for(int z=-3;z<=3;z++)f.blocks.put(new BlockPos(x,63,z),"minecraft:stone");return f;}
    @Test void onlyObservedHitsSupplySupportAndUnknownRaysStayUnknown() {
        var f=floor();var down=EyeRayPerception.sample(f,pose(90),false);
        var observed=down.getAsJsonObject("scene").getAsJsonArray("floor");
        assertTrue(observed.asList().stream().allMatch(v->v.getAsString().equals("support")));
        f.unknown=true;var unknown=EyeRayPerception.sample(f,pose(90),false).getAsJsonObject("scene");
        assertTrue(unknown.getAsJsonArray("floor").asList().stream().allMatch(v->v.getAsString().equals("unknown")));
        assertTrue(unknown.getAsJsonArray("head").asList().stream().allMatch(v->v.getAsString().equals("unknown")));
    }
    @Test void aPartialShapeDoesNotBecomeAFullHeightSupportingCube() {
        var f=floor();f.top=63.5;
        var scene=EyeRayPerception.sample(f,pose(90),false).getAsJsonObject("scene");
        assertTrue(scene.getAsJsonArray("floor").asList().stream().noneMatch(v->v.getAsString().equals("support")));
    }
    @Test void forwardMissesDoNotProveOverheadClearance() {
        var scene=EyeRayPerception.sample(new Field(),pose(0),false).getAsJsonObject("scene");
        assertTrue(scene.getAsJsonArray("head").asList().stream().allMatch(v->v.getAsString().equals("unknown")));
        var up=EyeRayPerception.sample(new Field(),pose(-90),false).getAsJsonObject("scene");
        assertTrue(up.getAsJsonArray("head").asList().stream().allMatch(v->v.getAsString().equals("clear")));
    }
    @Test void virtualAndLiveMeasurementsMatchWithoutImportingLiveMotion() {
        var f=floor();var live=EyeRayPerception.sample(f,pose(90),false);var virtual=EyeRayPerception.sample(f,pose(90),true);
        assertEquals(live.get("scene"),virtual.get("scene"));
        assertFalse(virtual.getAsJsonObject("scene").has("client_keys"));
        assertEquals(.6,virtual.getAsJsonObject("scene").get("body_width").getAsDouble());
    }
    @Test void perRayHitDistancePreventsFreeSpaceBehindTheFirstHit() {
        var view=EyeRayPerception.sample(new Field(),pose(-90),false);
        for(var element:view.getAsJsonArray("rays")) {
            var ray=element.getAsJsonObject();ray.addProperty("type","block");ray.addProperty("distance",.1);
        }
        var scene=new SceneGeometry(view).measure(pose(-90));
        assertTrue(scene.getAsJsonArray("head").asList().stream().allMatch(v->v.getAsString().equals("unknown")));
    }
}
