package com.wavy.andynative.planner;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import net.minecraft.util.math.BlockPos;

/** A preview of skill-sized transitions, independent of a voxel route. */
public record MacroPlan(List<Step> steps, BlockPos start, BlockPos target,
    String reason, int expanded, int observations) {
    public static final int MAX_NODES = 5;

    public enum Skill {
        RUN(PrimitivePathPlanner.Skill.RUN, "local_astar"),
        DIG_DOWN(PrimitivePathPlanner.Skill.DIG_DOWN, "primitive_available"),
        DIG_SIDE(PrimitivePathPlanner.Skill.DIG_SIDE, "adapter_pending"),
        DIG_STAIR_UP(PrimitivePathPlanner.Skill.DIG_STAIR_UP, "adapter_pending"),
        DROP(null, "adapter_pending");

        final double unitCost;
        final String adapter;
        Skill(PrimitivePathPlanner.Skill reused, String adapter) {
            // Reuse the deterministic muscle prices; do not compile a voxel route.
            this.unitCost = reused == null ? 0.18 : reused.unitCostTenths() / 10.0;
            this.adapter = adapter;
        }
    }

    public record Step(Skill skill, BlockPos from, BlockPos to, double units,
        String material, String boundary, List<BlockPos> localRoute, String routeEvaluator) {
        public Step(Skill skill, BlockPos from, BlockPos to, double units, String material, String boundary) {
            this(skill, from, to, units, material, boundary, List.of(), "geometry");
        }
        public Step {
            from = from.toImmutable();
            to = to.toImmutable();
            localRoute = localRoute.stream().map(BlockPos::toImmutable).toList();
        }
        public double cost() { return units * skill.unitCost; }
        public String command() {
            return switch (skill) {
                case DIG_DOWN -> "digdown(" + from.getY() + "," + to.getY() + ")";
                case RUN -> "runLocalAStar(" + coord(to) + ")";
                case DIG_SIDE -> "digside(" + coord(to) + ")";
                case DIG_STAIR_UP -> "digstairup(" + coord(to) + ")";
                case DROP -> "dropTo(" + coord(to) + ")";
            };
        }
    }

    public MacroPlan {
        steps = List.copyOf(steps);
        start = start.toImmutable();
        target = target.toImmutable();
    }
    public boolean found() { return reason.isEmpty(); }
    public double cost() { return steps.stream().mapToDouble(Step::cost).sum(); }

    public JsonObject toJson(String requestId) {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "andy_macro_plan_v1");
        result.addProperty("request_id", requestId);
        result.addProperty("state", found() ? "preview" : "unavailable");
        result.addProperty("executed", false);
        result.addProperty("reason", reason);
        result.addProperty("cost", cost());
        result.addProperty("expanded_macro_states", expanded);
        result.addProperty("terrain_observations", observations);
        result.addProperty("max_nodes", MAX_NODES);
        result.addProperty("coordinate_contract", "feet_block");
        JsonArray nodes = new JsonArray(), transitions = new JsonArray(), lines = new JsonArray();
        List<String> chat = new ArrayList<>();
        if (!found()) {
            chat.add("[Macroplan] No preview: " + reason);
        } else {
            chat.add("[Macroplan] Preview: " + (steps.size() + 1) + " nodes, cost "
                + String.format(Locale.ROOT, "%.2f", cost()) + "; no movement executed.");
            nodes.add(node(start, "start"));
            chat.add("[Macroplan] 0: (" + coord(start) + ") start");
            for (int i = 0; i < steps.size(); i++) {
                Step step = steps.get(i);
                String boundary = i == steps.size() - 1 ? "target" : step.boundary();
                nodes.add(node(step.to(), boundary));
                JsonObject edge = new JsonObject();
                edge.addProperty("skill", step.skill().name());
                edge.addProperty("command", step.command());
                edge.addProperty("adapter", step.skill().adapter);
                edge.addProperty("material", step.material());
                edge.addProperty("cost", step.cost());
                edge.addProperty("route_evaluator", step.routeEvaluator());
                if (!step.localRoute().isEmpty()) {
                    JsonArray local = new JsonArray();
                    for (BlockPos p : step.localRoute()) local.add(node(p, "local walking waypoint"));
                    edge.add("local_route", local);
                }
                transitions.add(edge);
                String adapter = step.skill().adapter.equals("adapter_pending") ? " [adapter pending]" : "";
                chat.add("[Macroplan] " + (i + 1) + ": (" + coord(step.to()) + ") via "
                    + step.command() + " — " + boundary + adapter);
            }
        }
        for (String line : chat) lines.add(line);
        result.add("nodes", nodes);
        result.add("steps", transitions);
        result.add("chat_lines", lines);
        return result;
    }

    private static JsonObject node(BlockPos feet, String reason) {
        JsonObject node = new JsonObject();
        node.addProperty("x", feet.getX()); node.addProperty("y", feet.getY()); node.addProperty("z", feet.getZ());
        node.addProperty("reason", reason);
        return node;
    }
    static String coord(BlockPos p) { return p.getX() + "," + p.getY() + "," + p.getZ(); }
}
