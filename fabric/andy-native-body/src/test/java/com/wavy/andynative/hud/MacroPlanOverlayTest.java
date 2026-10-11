package com.wavy.andynative.hud;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

final class MacroPlanOverlayTest {
    @Test void projectsAllCoordinatesAndSkillsAsAnOrderedGraph() {
        var plan = JsonParser.parseString("""
            {"state":"preview","dimension":"minecraft:overworld",
             "nodes":[{"x":1024,"y":63,"z":1278},{"x":1026,"y":63,"z":1278},{"x":1026,"y":57,"z":1278}],
             "steps":[{"skill":"RUN","command":"runLocalAStar(1026,63,1278)"},
                      {"skill":"DIG_DOWN","command":"digdown(63,57)"}]}
            """).getAsJsonObject();
        var graph = MacroPlanOverlay.graph(plan);
        assertEquals("nodes_and_edges_graph_v1", graph.get("schema").getAsString());
        assertEquals("minecraft:overworld", graph.get("dimension").getAsString());
        assertEquals(3, graph.getAsJsonArray("nodes").size());
        assertEquals(2, graph.getAsJsonArray("edges").size());
        var edge = graph.getAsJsonArray("edges").get(1).getAsJsonObject();
        assertEquals(1, edge.get("from").getAsInt()); assertEquals(2, edge.get("to").getAsInt());
        assertEquals("digdown(63,57)", edge.get("label").getAsString());
        assertEquals(57, graph.getAsJsonArray("nodes").get(2).getAsJsonObject().get("y").getAsInt());
        assertFalse(plan.getAsJsonArray("nodes").get(0).getAsJsonObject().has("color"));
    }

    @Test void unavailablePlanClearsPreviousVisualization() {
        var plan = JsonParser.parseString("{\"state\":\"unavailable\",\"dimension\":\"minecraft:overworld\"}").getAsJsonObject();
        var graph = MacroPlanOverlay.graph(plan);
        assertTrue(graph.get("clear").getAsBoolean());
        assertTrue(graph.getAsJsonArray("nodes").isEmpty());
        assertTrue(graph.getAsJsonArray("edges").isEmpty());
    }

    @Test void alreadyAtTargetCanDisplayOneNode() {
        var graph = MacroPlanOverlay.graph(JsonParser.parseString("""
            {"state":"preview","nodes":[{"x":0,"y":63,"z":0}],"steps":[]}
            """).getAsJsonObject());
        assertEquals(1, graph.getAsJsonArray("nodes").size());
        assertEquals(0, graph.getAsJsonArray("edges").size());
    }

    @Test void malformedPreviewCannotDisplayAMisconnectedRoute() {
        assertThrows(IllegalArgumentException.class, () -> MacroPlanOverlay.graph(JsonParser.parseString("""
            {"state":"preview","nodes":[{"x":0,"y":63,"z":0},{"x":2,"y":63,"z":0}],"steps":[]}
            """).getAsJsonObject()));
    }

    @Test void localWalkingRouteBecomesAnEdgeBendRatherThanAnExtraMacroNode() {
        var graph = MacroPlanOverlay.graph(JsonParser.parseString("""
            {"state":"preview","nodes":[{"x":0,"y":64,"z":0},{"x":6,"y":64,"z":0}],
             "steps":[{"skill":"RUN","command":"runLocalAStar(6,64,0)",
             "local_route":[{"x":0,"y":64,"z":0},{"x":3,"y":64,"z":3},{"x":6,"y":64,"z":0}]}]}
            """).getAsJsonObject());
        assertEquals(2, graph.getAsJsonArray("nodes").size());
        var via = graph.getAsJsonArray("edges").get(0).getAsJsonObject().getAsJsonArray("via");
        assertEquals(1, via.size()); assertEquals(3, via.get(0).getAsJsonObject().get("z").getAsInt());
    }
}
