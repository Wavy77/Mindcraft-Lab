package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.planner.PlannerPort;
import java.nio.file.Path;
import java.util.function.Consumer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;

/** Standalone task facade; reuses the existing concept motor bridge without touching resource routing. */
public final class ConceptGrowNavigation {
    public static final String TASK = "conceptgrow_navigation";
    private final ConceptApproachTrial executor;
    private final Consumer<JsonObject> publishStatus;
    private JsonObject last = new JsonObject();
    private String requestId = "";
    private String taskName=TASK;
    private boolean active;
    private int ticks;
    private final Path logs;
    private final Consumer<JsonObject> publishGraph;
    private ConceptGrowSearch discovery;
    private Object discoveryWorld;
    private JsonObject conceptSelection;

    public ConceptGrowNavigation(PlannerPort original, MotorIntentBus bus, Path logs,
        Consumer<JsonObject> publishGraph, Consumer<JsonObject> publishStatus) {
        this(original,bus,logs,publishGraph,publishStatus,new com.wavy.andynative.planner.ScaffoldMaterialService(),
            new com.wavy.andynative.control.NativeInventoryAutomation("concept_bridge"));
    }
    public ConceptGrowNavigation(PlannerPort original, MotorIntentBus bus, Path logs,
        Consumer<JsonObject> publishGraph, Consumer<JsonObject> publishStatus,
        com.wavy.andynative.planner.ScaffoldMaterialService materials,com.wavy.andynative.control.NativeInventoryAutomation inventory) {
        executor = new ConceptApproachTrial(original, bus, logs, publishGraph, () -> "direct_concept_test",materials,inventory);
        this.publishStatus = publishStatus; this.logs=logs; this.publishGraph=publishGraph;
        last.addProperty("state", "idle");
    }
    public void walkToTree(MinecraftClient client,long seed,String id) {
        walkToConcept(client,seed,id,"TREE");
    }
    public void walkToConcept(MinecraftClient client,long seed,String id,String name) {
        var concept=SpatialConcept.named(name); // Validate before cancelling an existing task.
        cancel("replaced_by_concept_goal");
        taskName=TASK;
        requestId=id;active=true;ticks=0;conceptSelection=new JsonObject();
        conceptSelection.addProperty("goal_concept",concept.id());conceptSelection.addProperty("concept_threshold",concept.threshold());
        conceptSelection.addProperty(concept.id().toLowerCase(java.util.Locale.ROOT)+"_threshold",concept.threshold());
        if(client==null||client.player==null||!new MinecraftGrowWorld(client).available()) {
            discoveryFailure("GETTO_CONCEPT_REQUIRES_OVERWORLD_BODY");return;
        }
        discoveryWorld=client.world;
        discovery=ConceptGrowSearch.walkToConcept(new MinecraftGrowWorld(client),client.player.getBlockPos(),seed,concept.id());
        discovery.recordTo(logs,"getto_concept",id);
        discoveryUpdate(client);
    }
    private void discoveryFailure(String reason) {
        last=new JsonObject(); last.addProperty("state","failed"); last.addProperty("phase","discovering");
        last.addProperty("reason",reason); last.addProperty("executed",false);
        last.addProperty("legacy_execution_fallback",false); active=false;
        if(discovery!=null) { discovery.closeReplay(); discovery=null; }
        publishStatus.accept(status());
    }
    private void discoveryUpdate(MinecraftClient client) {
        var frame=discovery.snapshot(requestId,client.world.getRegistryKey().getValue().toString());
        publishGraph.accept(frame);
        last=new JsonObject(); last.addProperty("state","running");
        last.addProperty("phase",discovery.state().equals("verifying") ? "verifying_concept_destination" : "discovering");
        last.addProperty("reason",frame.get("last_decision").getAsString());
        last.addProperty("executed",false); last.addProperty("legacy_execution_fallback",false);
        for(String key: new String[]{"goal","concept_candidate_count","selected_concept_activation","target_selection","concept_replay_log","diffuser","selected_view_artifact","attended_region","selected_close_activation","arrival_contract","frozen_diffuser_archive","frozen_diffuser_archive_state"})
            if(frame.has(key)) conceptSelection.add(key,frame.get(key).deepCopy());
        publishStatus.accept(status());
    }
    public void start(MinecraftClient client, BlockPos goal, long seed, String id) {
        begin(client, goal, seed, null, id,TASK);
    }
    /** Numeric getto is a feet destination, independent of the block's resource family. */
    public void startCoordinate(MinecraftClient client,BlockPos goal,long seed,String id) {
        begin(client,goal,seed,null,id,"getto");
    }
    public void executePreview(MinecraftClient client, ConceptGrowSearch selected, String id) {
        begin(client, selected.goal(), selected.seed(), selected, id,TASK);
    }
    private void begin(MinecraftClient client, BlockPos goal, long seed, ConceptGrowSearch selected, String id,String command) {
        cancel("replaced_by_direct_concept_test");
        conceptSelection=null;
        taskName=command;
        requestId = id; active = true; ticks = 0;
        if(command.equals("getto"))executor.startCoordinate(client,goal,seed);
        else executor.startStandalone(client, goal, seed, selected);
        update();
    }
    public void tick(MinecraftClient client, long now) {
        if (!active) return;
        if(discovery!=null) {
            if(client==null || client.player==null || client.world!=discoveryWorld) {
                discovery.cancel("world changed during concept diffusion"); discoveryFailure("BODY_WORLD_CHANGED"); return;
            }
            if(!client.player.getBlockPos().equals(discovery.start())) {
                discovery.cancel("BODY left concept diffusion source"); discoveryFailure("GETTO_CONCEPT_SOURCE_MOVED"); return;
            }
            try {
                discovery.advance(System.nanoTime()+4_000_000L); ticks++;
                if(ticks%4==0 || !discovery.running()) discoveryUpdate(client);
                if(discovery.running()) return;
                if(!discovery.state().equals("preview")) {
                    discoveryFailure(conceptSelection.get("goal_concept").getAsString()+"_DESTINATION_NOT_FOUND:"+discovery.state()); return;
                }
                discovery.prepareForExecution();
                executor.startWalkingRoute(client,discovery);
                discovery=null; update();
            } catch(RuntimeException error) {
                org.slf4j.LoggerFactory.getLogger(getClass()).warn("Concept discovery failed",error);
                discoveryFailure("CONCEPT_DISCOVERY_ERROR:"+error.getMessage());
            }
            return;
        }
        executor.tick(client, now);
        ticks++;
        var current = executor.status();
        if (ticks % 4 == 0 || !current.get("state").getAsString().equals(last.get("state").getAsString())) update();
    }
    private void update() {
        last = executor.status();
        String state = last.get("state").getAsString();
        if (state.equals("succeeded") || state.equals("failed") || state.equals("cancelled")) active = false;
        publishStatus.accept(status());
    }
    public void pauseForSafety(long elapsed) { if (active) executor.pauseForSafety(elapsed); }
    public void cancel(String reason) {
        if (!active) return;
        if(discovery!=null) {
            discovery.cancel(reason); publishGraph.accept(discovery.snapshot(requestId,""));
            discovery.closeReplay(); discovery=null;
        } else {
            last = executor.status(); executor.reset(reason);
        }
        last.addProperty("state", "cancelled"); last.addProperty("phase", "cancelled"); last.addProperty("reason", reason);
        active = false; publishStatus.accept(status());
    }
    public JsonObject status() {
        var result = last.deepCopy();
        if(conceptSelection!=null) conceptSelection.asMap().forEach((key,value)->result.add(key,value.deepCopy()));
        result.addProperty("schema", "native_task_status_v1"); result.addProperty("task", taskName);
        if(taskName.equals("getto")) {
            result.addProperty("coordinate_contract","feet_block");result.addProperty("route_nodes_displayed",true);
        }
        result.addProperty("request_id", requestId);
        return result;
    }
}
