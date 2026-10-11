package com.wavy.andynative.conceptpath;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** A preview only. Internal corridor samples are evidence, never macro search nodes. */
public record ConceptPlan(List<ConceptNodeGenerator.Node> nodes, List<Edge> edges, String reason,
    int probes, int regions, int expanded, int edgeChecks, int observations, String searchLimit) {
    public enum Skill { RUN, DIG_DOWN, DIG_UP, DIG_SIDE, DIG_STAIR_DOWN, DIG_STAIR_UP, SWIM, PLACE }
    public record Edge(Skill skill, BlockPos from, BlockPos to, double cost, Set<BlockPos> breaks,
        Set<BlockPos> requiredSupports, List<ConceptProbe.Sample> evidence, int conceptChanges) {
        public Edge {
            breaks = Set.copyOf(breaks); requiredSupports = Set.copyOf(requiredSupports); evidence = List.copyOf(evidence);
        }
        public String command() {
            return switch (skill) {
                case DIG_DOWN -> "digdown(" + from.getY() + "," + to.getY() + ")";
                default -> skill.name().toLowerCase(Locale.ROOT) + "(" + to.getX() + "," + to.getY() + "," + to.getZ() + ")";
            };
        }
    }
    public ConceptPlan { nodes = List.copyOf(nodes); edges = List.copyOf(edges); }
    public boolean found() { return reason.isEmpty(); }
    public double cost() { return edges.stream().mapToDouble(Edge::cost).sum(); }

    public JsonObject toJson(String requestId) {
        JsonObject json = new JsonObject();
        json.addProperty("schema", "andy_concept_plan_v1"); json.addProperty("request_id", requestId);
        json.addProperty("state", found() ? "preview" : "unavailable"); json.addProperty("executed", false);
        json.addProperty("reason", reason); json.addProperty("cost", cost());
        json.addProperty("coordinate_contract", "feet_block"); json.addProperty("concept_source", "hypothetical_loaded_world");
        json.addProperty("candidate_probes", probes); json.addProperty("concept_regions", regions);
        json.addProperty("expanded_macro_states", expanded); json.addProperty("edge_checks", edgeChecks);
        json.addProperty("terrain_observations", observations); json.addProperty("max_edges", ConceptPathPlanner.MAX_EDGES);
        json.addProperty("voxel_search_used", false);
        json.addProperty("search_limit", searchLimit); json.addProperty("optimality_proven", false);
        JsonArray nodeJson = new JsonArray(), edgeJson = new JsonArray(), chat = new JsonArray();
        if (!found()) chat.add("[Conceptplan] No preview: " + reason);
        else {
            chat.add("[Conceptplan] " + nodes.size() + " nodes, " + edges.size() + " skills, cost "
                + String.format(Locale.ROOT, "%.2f", cost()) + "; preview only.");
            if (!searchLimit.isEmpty()) chat.add("[Conceptplan] Search budget reached; showing the best validated preview found.");
            for (int i = 0; i < nodes.size(); i++) {
                var node = nodes.get(i); JsonObject n = node.sample().toJson();
                n.addProperty("region", node.region());
                String boundary = i == 0 ? "start" : i == nodes.size() - 1 ? "goal"
                    : nodes.get(i - 1).sample().dominant() != node.sample().dominant()
                        ? "concept transition" : "skill transition";
                n.addProperty("reason", boundary); nodeJson.add(n);
                BlockPos p = node.position();
                chat.add(String.format(Locale.ROOT, "[Conceptplan] %d: (%d,%d,%d) SURFACE=%.2f CAVE=%.2f confidence=%.2f — %s%s",
                    i, p.getX(), p.getY(), p.getZ(), node.sample().surface(), node.sample().cave(), node.sample().confidence(),
                    boundary, i == 0 ? "" : " via " + edges.get(i - 1).command()));
            }
            for (var edge : edges) {
                JsonObject e = new JsonObject(); e.addProperty("skill", edge.skill().name());
                e.addProperty("command", edge.command()); e.addProperty("cost", edge.cost());
                e.addProperty("predicted_breaks", edge.breaks().size()); e.addProperty("concept_changes", edge.conceptChanges());
                e.addProperty("adapter", "preview_only");
                JsonArray observations = new JsonArray(); for (var sample : edge.evidence()) observations.add(sample.toJson());
                e.add("concept_evidence", observations); edgeJson.add(e);
            }
        }
        json.add("nodes", nodeJson); json.add("steps", edgeJson); json.add("chat_lines", chat);
        return json;
    }

    /** Reuse only the optional renderer protocol; no old macro planner or A* route is involved. */
    public JsonObject graph(String dimension) {
        JsonObject graph = new JsonObject(); graph.addProperty("schema", "nodes_and_edges_graph_v1");
        graph.addProperty("dimension", dimension);
        JsonArray ns = new JsonArray(), es = new JsonArray();
        if (!found()) graph.addProperty("clear", true);
        else {
            for (int i = 0; i < nodes.size(); i++) {
                var node = nodes.get(i); JsonObject n = node.sample().toJson();
                n.addProperty("color", i == 0 ? 0xFF55E6FF : i == nodes.size() - 1 ? 0xFFFFD740
                    : node.sample().dominant() == ConceptProbe.Dominant.CAVE ? 0xFFC792EA : 0xFF7CFF9B);
                ns.add(n);
            }
            for (int i = 0; i < edges.size(); i++) {
                JsonObject e = new JsonObject(); e.addProperty("from", i); e.addProperty("to", i + 1);
                e.addProperty("label", edges.get(i).command());
                e.addProperty("color", switch (edges.get(i).skill()) {
                    case DIG_DOWN, DIG_STAIR_DOWN -> 0xFFFFA657;
                    case DIG_SIDE -> 0xFFFF79C6;
                    case DIG_UP, DIG_STAIR_UP -> 0xFFC792EA;
                    default -> 0xFFE8F6FF;
                }); es.add(e);
            }
        }
        graph.add("nodes", ns); graph.add("edges", es); return graph;
    }
    public static JsonObject coord(BlockPos p) {
        JsonObject json = new JsonObject(); json.addProperty("x", p.getX()); json.addProperty("y", p.getY()); json.addProperty("z", p.getZ());
        return json;
    }
}
