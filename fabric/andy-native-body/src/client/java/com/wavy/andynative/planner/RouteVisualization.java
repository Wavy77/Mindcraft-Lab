package com.wavy.andynative.planner;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;

/** Projects the actual selected A* route, preserving every feet node and transition. */
public final class RouteVisualization {
    private RouteVisualization() {}

    public static JsonObject clear(String reason) {
        JsonObject graph = new JsonObject();
        graph.addProperty("schema", "nodes_and_edges_graph_v1");
        graph.addProperty("clear", true);
        graph.addProperty("reason", reason);
        graph.add("nodes", new JsonArray());
        graph.add("edges", new JsonArray());
        return graph;
    }

    public static JsonObject found(VoxelRoutePlanner.Result result, int executableNodes) {
        if (!result.found() || result.steps().isEmpty() || executableNodes < 1
            || executableNodes > result.steps().size()) throw new IllegalArgumentException("Invalid selected route");
        JsonObject graph = new JsonObject();
        graph.addProperty("schema", "nodes_and_edges_graph_v1");
        graph.addProperty("state", "found");
        graph.addProperty("expanded", result.expanded());
        graph.addProperty("executable_nodes", executableNodes);
        JsonArray nodes = new JsonArray(), edges = new JsonArray();
        for (int i = 0; i < result.steps().size(); i++) {
            var step = result.steps().get(i);
            JsonObject node = new JsonObject();
            node.addProperty("x", step.feet().getX());
            node.addProperty("y", step.feet().getY());
            node.addProperty("z", step.feet().getZ());
            int color = i == 0 ? 0xFF55E6FF : i == result.steps().size() - 1 ? 0xFFFFD740 : 0xFF7CFF9B;
            node.addProperty("color", i < executableNodes ? color : dim(color));
            nodes.add(node);
            if (i == 0 || step.feet().equals(result.steps().get(i - 1).feet())) continue;
            JsonObject edge = new JsonObject();
            edge.addProperty("from", i - 1);
            edge.addProperty("to", i);
            edge.addProperty("label", step.move().name());
            edge.addProperty("executable", i < executableNodes);
            int edgeColor = switch (step.move()) {
                case DIG_DOWN -> 0xFFFFA657;
                case DIG_HORIZONTAL -> 0xFFFF79C6;
                case DIG_UP, STEP_UP -> 0xFFC792EA;
                case DROP -> 0xFF82AAFF;
                case SWIM -> 0xFF40CFFF;
                case SLOW_BRIDGE, PLACE_UP -> 0xFFFFD740;
                case SPRINT_JUMP -> 0xFFFF6060;
                default -> 0xFFE8F6FF;
            };
            edge.addProperty("color", i < executableNodes ? edgeColor : dim(edgeColor));
            edges.add(edge);
        }
        graph.add("nodes", nodes);
        graph.add("edges", edges);
        return graph;
    }

    private static int dim(int color) { return (color & 0x00FFFFFF) | 0x50000000; }
}
