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
    public ConceptGrowSession(Path logDirectory,Consumer<JsonObject> publish) {
        this.logDirectory=logDirectory; this.publish=publish;
    }
    public void start(MinecraftClient client,BlockPos goal,long seed,String id) {
        var world=new MinecraftGrowWorld(client);
        if(!world.available()) throw new IllegalStateException("CONCEPTGROW_REQUIRES_OVERWORLD_BODY");
        if(search!=null && search.running()) { search.cancel("replaced by new preview"); emit(); }
        requestId=id; dimension=client.world.getRegistryKey().getValue().toString(); originalWorld=client.world;
        tick=0; terminalPublished=false; log=null;
        search=new ConceptGrowSearch(world,client.player.getBlockPos(),goal,seed);
        try {
            Files.createDirectories(logDirectory);
            String stamp=DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmssSSS'Z'").withZone(ZoneOffset.UTC).format(Instant.now());
            log=logDirectory.resolve(stamp+"_conceptgrow_"+java.util.UUID.randomUUID().toString().substring(0,8)+".jsonl");
        } catch(java.io.IOException error) { LoggerFactory.getLogger("andy_native_body/conceptgrow").warn("Preview log unavailable",error); }
        emit();
    }
    public void tick(MinecraftClient client) {
        if(search==null || !search.running()) return;
        tick++;
        if(client.world!=originalWorld || client.player==null) search.cancel("world changed or BODY disconnected");
        else if(!client.player.getBlockPos().equals(search.start())) search.cancel("BODY left preview source; no controls were issued");
        else {
            long deadline=System.nanoTime()+4_000_000L;
            search.advance(deadline);
        }
        if(tick%4==0 || !search.running() && !terminalPublished) emit();
    }
    public void stop(String id,boolean clear) {
        if(search!=null && search.running()) search.cancel("stopped by user");
        JsonObject result=search==null ? new JsonObject() : search.snapshot(requestId,dimension);
        // Stop acknowledgements correlate to this command, not the original start command.
        result.addProperty("schema","andy_concept_grow_v1"); result.addProperty("request_id",id);
        result.addProperty("state",clear ? "cleared" : "cancelled"); result.addProperty("executed",false);
        if(clear || search==null) {
            JsonObject graph=new JsonObject(); graph.addProperty("schema","nodes_and_edges_graph_v1");
            graph.addProperty("channel","conceptgrow"); graph.addProperty("dimension",dimension); graph.addProperty("clear",true);
            result.add("graph",graph); search=null;
        }
        var lines=new com.google.gson.JsonArray(); lines.add("[Conceptgrow] "+(clear ? "Preview cleared." : "Search stopped; last preview retained."));
        result.add("chat_lines",lines); publish.accept(result); writeLog(result); terminalPublished=true;
    }
    private void emit() {
        JsonObject result=search.snapshot(requestId,dimension);
        if(log!=null) result.addProperty("log_path",log.toString());
        publish.accept(result);
        writeLog(result);
        terminalPublished=!search.running();
    }
    private void writeLog(JsonObject result) {
        if(log!=null) try {
            Files.writeString(log,result+System.lineSeparator(),StandardOpenOption.CREATE,StandardOpenOption.APPEND);
        } catch(java.io.IOException error) { log=null; LoggerFactory.getLogger("andy_native_body/conceptgrow").warn("Preview log write failed",error); }
    }
    public void close() { if(search!=null && search.running()) { search.cancel("BODY shutdown"); emit(); } }
}
