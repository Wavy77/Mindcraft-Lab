package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptPlan;
import java.util.function.Consumer;
import java.util.function.LongSupplier;

/** Presentation only: snapshots the real search without advancing it or dispatching motors. */
final class ConceptApproachView {
    static final String CHANNEL = "concept_approach";
    private final Consumer<JsonObject> publish;
    private final LongSupplier clock;
    private String id = "", resource = "", dimension = "", lastPhase = "";
    private ConceptGrowSearch lastSearch;
    private long lastUpdate;
    private boolean visible;

    ConceptApproachView(Consumer<JsonObject> publish) { this(publish, System::nanoTime); }
    ConceptApproachView(Consumer<JsonObject> publish, LongSupplier clock) { this.publish = publish; this.clock = clock; }
    void configure(String id, String resource) { this.id = id; this.resource = resource; }

    void query(ConceptApproachQueries.Preview preview) {
        long now = clock.getAsLong();
        if (preview.search() == lastSearch && preview.state().equals(lastPhase)
            && (!preview.state().equals("pending") || now - lastUpdate < 200_000_000L)) return;
        lastSearch = preview.search(); lastPhase = preview.state(); lastUpdate = now;
        var result = preview.search().snapshot(id, preview.dimension()); // Same serializer as conceptgrow.
        result.add("goal", ConceptPlan.coord(preview.goal()));
        result.addProperty("state", preview.state().equals("voxel_fallback") ? "voxel_fallback"
            : preview.state().equals("found") ? "selected" : "planning");
        send(result, "evaluating_stance", preview.reason(), preview.state().equals("voxel_fallback"));
    }

    void execution(JsonObject result, String phase, String reason) {
        result.addProperty("state", phase);
        send(result, phase, reason, phase.equals("voxel_fallback") || phase.equals("cancelled") || phase.equals("failed"));
    }

    private void send(JsonObject result, String phase, String reason, boolean clearGraph) {
        if (result.has("dimension")) dimension = result.get("dimension").getAsString();
        result.addProperty("schema", "andy_concept_grow_v1");
        result.addProperty("request_id", id); result.addProperty("resource", resource);
        result.addProperty("display_channel", CHANNEL); result.addProperty("approach_phase", phase);
        result.addProperty("reason", reason); result.addProperty("dimension", dimension);
        result.add("chat_lines", new JsonArray());
        JsonObject graph = clearGraph || !result.has("graph") ? new JsonObject() : result.getAsJsonObject("graph");
        graph.addProperty("schema", "nodes_and_edges_graph_v1");
        graph.addProperty("channel", CHANNEL); graph.addProperty("dimension", dimension);
        if (clearGraph) graph.addProperty("clear", true);
        result.add("graph", graph);
        visible = !phase.equals("cleared");
        publish.accept(result);
    }

    void clear(String reason) {
        if (visible) {
            var result = new JsonObject(); result.addProperty("state", "cleared");
            send(result, "cleared", reason, true);
        }
        lastSearch = null; lastPhase = ""; lastUpdate = 0;
    }
}
