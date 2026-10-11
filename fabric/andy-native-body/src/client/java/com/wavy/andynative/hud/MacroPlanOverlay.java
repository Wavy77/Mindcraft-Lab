package com.wavy.andynative.hud;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.function.Consumer;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.MinecraftClient;
import net.minecraft.text.Text;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Optional, operator-local renderer bridge; never sends a server chat command. */
public final class MacroPlanOverlay {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/macro_overlay");
    private MacroPlanOverlay() {}

    public static void show(MinecraftClient client, JsonObject plan) {
        showGraph(client, graph(plan), "Macroplan");
    }

    @SuppressWarnings({"rawtypes", "unchecked"})
    public static void showGraph(MinecraftClient client, JsonObject graph, String label) {
        if (client.world == null) return;
        String dimension = graph.has("dimension") ? graph.get("dimension").getAsString() : "";
        if (!dimension.isEmpty() && !dimension.equals(client.world.getRegistryKey().getValue().toString())) return;
        try {
            // Standard-library Consumer<String> + JSON keeps nodes_and_edges optional.
            var renderers = FabricLoader.getInstance().getEntrypoints("nodes_and_edges:overlay", Consumer.class);
            if (renderers.isEmpty()) {
                if (client.player != null && !graph.has("clear")) client.player.sendMessage(Text.literal(
                    "[" + label + "] Install/update nodes_and_edges in this client to see the overlay."), false);
                return;
            }
            String json = graph.toString();
            for (Consumer renderer : renderers) renderer.accept(json);
        } catch (RuntimeException | LinkageError error) {
            LOGGER.warn("Route overlay unavailable", error);
            if (client.player != null) client.player.sendMessage(Text.literal(
                "[" + label + "] Overlay unavailable."), false);
        }
    }

    static JsonObject graph(JsonObject plan) {
        JsonObject graph = new JsonObject();
        graph.addProperty("schema", "nodes_and_edges_graph_v1");
        graph.addProperty("dimension", plan.has("dimension") ? plan.get("dimension").getAsString() : "");
        JsonArray nodes = new JsonArray(), edges = new JsonArray();
        if (!"preview".equals(plan.get("state").getAsString())) {
            graph.addProperty("clear", true);
        } else {
            JsonArray plannedNodes = plan.getAsJsonArray("nodes"), steps = plan.getAsJsonArray("steps");
            if (plannedNodes == null || steps == null || plannedNodes.isEmpty() || plannedNodes.size() > 5
                || steps.size() != plannedNodes.size() - 1) throw new IllegalArgumentException("Invalid macro route graph");
            for (int i = 0; i < plannedNodes.size(); i++) {
                JsonObject node = plannedNodes.get(i).getAsJsonObject().deepCopy();
                node.addProperty("color", i == 0 ? 0xFF55E6FF : i == plannedNodes.size() - 1 ? 0xFFFFD740 : 0xFF7CFF9B);
                nodes.add(node);
            }
            for (int i = 0; i < steps.size(); i++) {
                JsonObject step = steps.get(i).getAsJsonObject(), edge = new JsonObject();
                edge.addProperty("from", i);
                edge.addProperty("to", i + 1);
                edge.addProperty("label", step.get("command").getAsString());
                if (step.has("local_route")) {
                    JsonArray local = step.getAsJsonArray("local_route"), via = new JsonArray();
                    for (int j = 1; j + 1 < local.size(); j++) via.add(local.get(j).deepCopy());
                    edge.add("via", via);
                }
                edge.addProperty("color", switch (step.get("skill").getAsString()) {
                    case "DIG_DOWN" -> 0xFFFFA657;
                    case "DIG_SIDE" -> 0xFFFF79C6;
                    case "DIG_STAIR_UP" -> 0xFFC792EA;
                    case "DROP" -> 0xFF82AAFF;
                    default -> 0xE6E8F6FF;
                });
                edges.add(edge);
            }
        }
        graph.add("nodes", nodes); graph.add("edges", edges);
        return graph;
    }
}
