package com.wavy.andynative.hud;

import static org.junit.jupiter.api.Assertions.*;

import com.google.gson.JsonParser;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class PhysicsDiffuserInspectorTest {
    @Test void picksNearestVisibleFractionalNodeAndSkipsTheGoalMarker() {
        var graph = JsonParser.parseString("""
            {"nodes":[
                {"x":2.1,"y":64.2,"z":1.23,"inspection":{"id":2}},
                {"x":1.1,"y":64.2,"z":1.23},
                {"x":3.1,"y":64.2,"z":1.23,"inspection":{"id":3}},
                {"x":2.1,"y":64.2,"z":1.23,"inspection":{"id":4}}
            ]}
            """).getAsJsonObject();
        var from = new Vec3d(0, 64.7, 1.23);
        var hit = PhysicsDiffuserInspector.pick(graph, from, new Vec3d(4, 64.7, 1.23));
        assertNotNull(hit);
        assertEquals(4, hit.getAsJsonObject("inspection").get("id").getAsLong());
        assertNull(PhysicsDiffuserInspector.pick(graph, from, new Vec3d(1.5, 64.7, 1.23)));
    }
}
