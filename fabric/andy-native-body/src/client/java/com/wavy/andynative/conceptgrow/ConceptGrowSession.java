package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.function.Consumer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import org.slf4j.LoggerFactory;

/** Preview lifecycle only. Never references the motor bus, tasks or the original planner. */
public final class ConceptGrowSession {
    private final Path logDirectory;
    private final Consumer<JsonObject> publish;
    private ConceptGrowSearch search;
    private Object originalWorld;
    private String requestId="", dimension="";
    private Path log;
    private int tick;
    private boolean terminalPublished;
    private SlowConceptPlayback slow;
    private JsonObject lastPublished;
    public ConceptGrowSession(Path logDirectory,Consumer<JsonObject> publish) {
        this.logDirectory=logDirectory; this.publish=publish;
    }
    public void start(MinecraftClient client,BlockPos goal,long seed,String id) {
        start(client,goal,seed,id,false);
    }
    public void start(MinecraftClient client,BlockPos goal,long seed,String id,boolean slowed) {
        var world=new MinecraftGrowWorld(client);
        if(!world.available()) throw new IllegalStateException("CONCEPTGROW_REQUIRES_OVERWORLD_BODY");
        if(search!=null) { if(search.running()) { search.cancel("replaced by new preview"); emit(); } search.closeReplay(); }
        requestId=id; dimension=client.world.getRegistryKey().getValue().toString(); originalWorld=client.world;
        tick=0; terminalPublished=false; log=null; lastPublished=null;
        search=new ConceptGrowSearch(world,client.player.getBlockPos(),goal,seed);
        slow=slowed ? new SlowConceptPlayback() : null;
        if(slow!=null) search.observeExploration(slow::observe);
        try {
            Files.createDirectories(logDirectory);
            String stamp=DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmssSSS'Z'").withZone(ZoneOffset.UTC).format(Instant.now());
            log=logDirectory.resolve(stamp+(slowed ? "_slowconcept_" : "_conceptgrow_")+java.util.UUID.randomUUID().toString().substring(0,8)+".jsonl");
        } catch(java.io.IOException error) { LoggerFactory.getLogger("andy_native_body/conceptgrow").warn("Preview log unavailable",error); }
        search.recordTo(logDirectory, slowed ? "slowconcept_preview" : "conceptgrow_preview", requestId);
        emit();
    }
    public void tick(MinecraftClient client) {
        if(search==null || terminalPublished) return;
        tick++;
        if(client.world!=originalWorld || client.player==null) {
            search.cancel("world changed or BODY disconnected"); if(slow!=null) slow.clear(); emit(); return;
        }
        else if(!client.player.getBlockPos().equals(search.start())) {
            search.cancel("BODY left preview source; no controls were issued"); if(slow!=null) slow.clear(); emit(); return;
        }
        else if(slow!=null) {
            long now=System.nanoTime();
            // Cached-world validation needs no spatial animation; keep it cooperative at normal speed.
            if(!slow.pending() && search.state().equals("verifying")) {
                search.advance(now+4_000_000L);
                if(tick%4==0 || !search.running()) emit();
                return;
            }
            if(!slow.ready(now)) return;
            if(!slow.pending() && search.running()) {
                slow.beforeAdvance(search.snapshot(requestId,dimension));
                search.advance(System.nanoTime()+4_000_000L);
            }
            if(slow.pending()) {
                var frame=slow.next(now);
                search.replayEvent("exploration_presented",frame.getAsJsonObject("exploration"));
                send(frame,false);
            } else emit();
            return;
        }
        else {
            long deadline=System.nanoTime()+4_000_000L;
            search.advance(deadline);
        }
        if(tick%4==0 || !search.running() && !terminalPublished) emit();
    }
    /** Transfer the finalized preview itself, keeping its selected nodes rather than planning again. */
    public ConceptGrowSearch takeExecutionRoute(MinecraftClient client) {
        requireExecutable(search, client.world == originalWorld, client.player == null ? null : client.player.getBlockPos());
        var selected = search;
        stop(requestId, true);
        selected.prepareForExecution();
        return selected;
    }
    static void requireExecutable(ConceptGrowSearch search, boolean sameWorld, BlockPos actualFeet) {
        if (search == null || !search.state().equals("preview"))
            throw new IllegalStateException("CONCEPTGROW_EXECUTE_REQUIRES_FINALIZED_PREVIEW");
        if (!sameWorld || !search.start().equals(actualFeet))
            throw new IllegalStateException("CONCEPTGROW_PREVIEW_SOURCE_CHANGED_REPLAN_FIRST");
    }
    public void stop(String id,boolean clear) {
        if(slow!=null) slow.clear();
        if(search!=null && search.running()) search.cancel("stopped by user");
        if(search!=null) search.observeExploration(null);
        if(search!=null) search.closeReplay();
        JsonObject result=!clear && slow!=null && lastPublished!=null ? lastPublished.deepCopy()
            : search==null ? new JsonObject() : search.snapshot(requestId,dimension);
        // Stop acknowledgements correlate to this command, not the original start command.
        result.addProperty("schema","andy_concept_grow_v1"); result.addProperty("request_id",id);
        result.addProperty("state",clear ? "cleared" : "cancelled"); result.addProperty("executed",false);
        if(slow!=null) slow.decorate(result);
        if(clear || search==null) {
            JsonObject graph=new JsonObject(); graph.addProperty("schema","nodes_and_edges_graph_v1");
            graph.addProperty("channel","conceptgrow"); graph.addProperty("dimension",dimension); graph.addProperty("clear",true);
            result.add("graph",graph); search=null;
            if(clear)result.add("frozen_exploration_graph",com.wavy.andynative.record.FrozenExplorationGraph.clear(dimension));
        }
        var lines=new com.google.gson.JsonArray(); lines.add((slow==null ? "[Conceptgrow] " : "[Slowconcept] ")+(clear ? "Preview cleared." : "Search stopped; last preview retained."));
        result.add("chat_lines",lines); publish.accept(result); writeLog(result); terminalPublished=true;
    }
    private void emit() {
        JsonObject result=search.snapshot(requestId,dimension);
        if(slow!=null) {
            slow.decorate(result);
            var lines=new com.google.gson.JsonArray();
            lines.add("[Slowconcept] "+search.state()+": one exploration observation every 350 ms; requested motors are previewed, Andy is not moved. Seed "+search.seed()+".");
            result.add("chat_lines",lines);
        }
        send(result,!search.running());
    }
    private void send(JsonObject result,boolean terminal) {
        lastPublished=result.deepCopy();
        if(log!=null) result.addProperty("log_path",log.toString());
        publish.accept(result);
        writeLog(result);
        terminalPublished=terminal;
        if (terminalPublished) search.closeReplay();
    }
    private void writeLog(JsonObject result) {
        result.addProperty("timestamp", Instant.now().toString());
        result.addProperty("monotonic_nanos", Long.toString(System.nanoTime()));
        if(log!=null) try {
            Files.writeString(log,result+System.lineSeparator(),StandardOpenOption.CREATE,StandardOpenOption.APPEND);
        } catch(java.io.IOException error) { log=null; LoggerFactory.getLogger("andy_native_body/conceptgrow").warn("Preview log write failed",error); }
    }
    public void close() { if(search!=null) { if(search.running()) { search.cancel("BODY shutdown"); emit(); } search.closeReplay(); } }
}
