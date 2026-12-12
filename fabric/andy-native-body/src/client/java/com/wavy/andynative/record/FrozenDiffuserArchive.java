package com.wavy.andynative.record;

import com.google.gson.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.awt.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import net.minecraft.util.math.BlockPos;

/** Read-only selection-time archives. No client, world, sensor, task or motor references are retained. */
public final class FrozenDiffuserArchive {
    private static final ThreadPoolExecutor WORKER=new ThreadPoolExecutor(1,1,0,TimeUnit.MILLISECONDS,
        new ArrayBlockingQueue<>(16),r->{var t=new Thread(r,"andy-frozen-diffuser-archive");t.setDaemon(true);return t;},new ThreadPoolExecutor.AbortPolicy());
    private static final Map<Path,Path> LATEST=new ConcurrentHashMap<>();
    private FrozenDiffuserArchive() {}
    static void forgetCachedLatest(Path directory) { LATEST.remove(directory.toAbsolutePath()); }
    public static Path archivePath(Path journal) {
        return journal.resolveSibling(journal.getFileName().toString().replaceFirst("\\.jsonl$","")+"_diffusers.json").toAbsolutePath();
    }
    public static CompletableFuture<Path> freeze(Path journal,JsonObject snapshot) {
        Path file=archivePath(journal),directory=file.getParent();var frozen=snapshot.deepCopy();
        frozen.addProperty("schema","andy_frozen_diffusers_v1");frozen.addProperty("journal",journal.toAbsolutePath().toString());
        frozen.addProperty("frozen_at",java.time.Instant.now().toString());
        var result=new CompletableFuture<Path>();
        try {
            WORKER.execute(()->{
                try {
                    atomicJson(file,frozen);
                    var marker=new JsonObject();marker.addProperty("archive",file.getFileName().toString());
                    atomicJson(directory.resolve("latest_frozen_diffusers.json"),marker);
                    LATEST.put(directory,file);result.complete(file);
                } catch(Exception error) { result.completeExceptionally(error); }
            });
        } catch(RejectedExecutionException busy) { result.completeExceptionally(busy); }
        return result;
    }
    public static CompletableFuture<JsonObject> inspect(Path directory,BlockPos coordinate,String requestId) {
        var result=new CompletableFuture<JsonObject>();
        try { WORKER.execute(()->{
            try { result.complete(inspectStored(directory.toAbsolutePath(),coordinate,requestId)); }
            catch(Exception error) { result.complete(failure(requestId,"DIFFUSER_ARCHIVE_UNAVAILABLE: "+error.getMessage())); }
        }); } catch(RejectedExecutionException busy) { result.complete(failure(requestId,"DIFFUSER_INSPECTION_BUSY")); }
        return result;
    }
    static JsonObject inspectStored(Path directory,BlockPos p,String requestId) throws Exception {
        Path file=LATEST.get(directory);
        if(file==null) {
            Path marker=directory.resolve("latest_frozen_diffusers.json");
            if(!Files.isRegularFile(marker))return failure(requestId,"NO_FROZEN_DIFFUSER_RUN: finish concept destination selection first");
            String name=JsonParser.parseString(Files.readString(marker)).getAsJsonObject().get("archive").getAsString();
            file=directory.resolve(name).normalize();
            if(!file.getParent().equals(directory)||!name.endsWith("_diffusers.json"))throw new IllegalArgumentException("invalid archive reference");
        }
        var archive=JsonParser.parseString(Files.readString(file)).getAsJsonObject();
        var selection=archive.getAsJsonObject("selection");var matches=new JsonArray();
        for(var entry:archive.getAsJsonArray("observations")) {
            var observation=entry.getAsJsonObject();
            if(same(observation,p)) {
                var copy=observation.deepCopy();
                if(!copy.has("view")&&copy.has("view_ref")) {
                    String ref=copy.get("view_ref").getAsString();
                    if(!archive.has("raw_views")||!archive.getAsJsonObject("raw_views").has(ref))throw new IllegalArgumentException("Missing archived view "+ref);
                    copy.add("view",archive.getAsJsonObject("raw_views").get(ref).deepCopy());
                }
                matches.add(copy);
            }
        }
        var reply=new JsonObject();reply.addProperty("request_id",requestId);reply.addProperty("archive",file.toString());
        reply.addProperty("executed",false);reply.addProperty("resampled",false);reply.addProperty("match_count",matches.size());
        reply.add("coordinate",coord(p));reply.addProperty("goal_concept",selection.get("goal_concept").getAsString());
        reply.add("frozen_at",archive.get("frozen_at").deepCopy());reply.add("selected_destination",selection.deepCopy());
        reply.add("frozen_exploration_graph",archive.has("exploration_graph")?archive.get("exploration_graph").deepCopy():FrozenExplorationGraph.from(archive));
        if(matches.isEmpty()) {
            reply.addProperty("state","not_sampled");reply.addProperty("reason","No recorded diffuser sampled that feet-block coordinate in the latest frozen run");
            var chat=new JsonArray();chat.add("[Diffuser] No recorded view at "+p.getX()+","+p.getY()+","+p.getZ()+". No new sampling performed.");
            reply.add("chat_lines",chat);return reply;
        }
        String stem=file.getFileName().toString().replaceFirst("\\.json$","")+"_inspect_"+p.getX()+"_"+p.getY()+"_"+p.getZ()+"_"+UUID.randomUUID().toString().substring(0,8);
        var artifacts=new JsonArray();var decisions=new JsonArray();int index=0;
        java.util.List<BufferedImage> thumbnails=new ArrayList<>();java.util.List<Path> sheets=new ArrayList<>();
        for(var entry:matches) {
            var observation=entry.getAsJsonObject();var imageSelection=observation.deepCopy();
            imageSelection.addProperty("inspection",true);
            imageSelection.addProperty("goal_concept",selection.get("goal_concept").getAsString());
            imageSelection.add("threshold",selection.get("threshold").deepCopy());imageSelection.add("candidate_count",selection.get("candidate_count").deepCopy());
            String decision=observation.has("decision")?observation.get("decision").getAsString():"intermediate observation; not a selectable route boundary";
            imageSelection.addProperty("decision",decision);
            var capture=new JsonObject();capture.add("selection",imageSelection);capture.addProperty("archive",file.toString());
            var descriptor=new JsonObject();descriptor.addProperty("format","7x7_ray_hit_grid");descriptor.addProperty("hypothetical",true);
            descriptor.addProperty("rgb_framebuffer_capture",false);
            descriptor.addProperty("png",directory.resolve(stem+"_"+index+".png").toString());
            descriptor.addProperty("snapshot",directory.resolve(stem+"_"+index+".json").toString());
            artifacts.add(SelectedDiffuserViewCapture.write(capture,descriptor));
            var reason=new JsonObject();reason.add("observation_id",observation.get("observation_id"));reason.addProperty("decision",decision);
            reason.add("activation",observation.get("activation"));reason.add("diffuser",observation.get("diffuser"));decisions.add(reason);
            // At most 12 thumbnails per page; every match is exported, without an unbounded bitmap.
            BufferedImage thumb=new BufferedImage(472,550,BufferedImage.TYPE_INT_RGB);var g=thumb.createGraphics();
            g.setColor(new Color(20,25,34));g.fillRect(0,0,472,550);g.setColor(Color.WHITE);g.setFont(new Font(Font.SANS_SERIF,Font.PLAIN,12));
            g.drawString("Observation "+observation.get("observation_id")+" | prefix "+observation.get("route_id"),8,16);
            g.drawImage(SelectedDiffuserViewCapture.render(capture),0,26,472,520,null);g.dispose();thumbnails.add(thumb);
            index++;
            if(thumbnails.size()==12 || index==matches.size()) {
                int cols=Math.min(3,thumbnails.size()),rows=(thumbnails.size()+cols-1)/cols;
                var sheet=new BufferedImage(cols*472,rows*550,BufferedImage.TYPE_INT_RGB);var sg=sheet.createGraphics();
                for(int i=0;i<thumbnails.size();i++)sg.drawImage(thumbnails.get(i),i%cols*472,i/cols*550,null);sg.dispose();
                Path page=directory.resolve(stem+"_contact_"+(sheets.size()+1)+".png");ImageIO.write(sheet,"png",page.toFile());sheets.add(page);thumbnails.clear();
            }
        }
        reply.addProperty("state","written");reply.add("artifacts",artifacts);reply.add("decisions",decisions);
        var pages=new JsonArray();sheets.forEach(f->pages.add(f.toString()));reply.add("contact_sheets",pages);
        Path report=directory.resolve(stem+"_report.json");reply.addProperty("report",report.toString());
        reply.add("graph",inspectionGraph(archive,matches,p));
        var chat=new JsonArray();chat.add("[Diffuser] "+matches.size()+" frozen views at "+p.getX()+","+p.getY()+","+p.getZ()+". No world resampling.");
        for(var page:sheets)chat.add("[Diffuser] "+page);chat.add("[Diffuser] Details: "+report);reply.add("chat_lines",chat);
        atomicJson(report,reply);return reply;
    }
    private static JsonObject inspectionGraph(JsonObject archive,JsonArray matches,BlockPos p) {
        var graph=new JsonObject();graph.addProperty("schema","nodes_and_edges_graph_v1");graph.addProperty("channel","diffuser_inspection");
        graph.addProperty("dimension",archive.has("dimension")?archive.get("dimension").getAsString():"minecraft:overworld");
        var nodes=new JsonArray();var edges=new JsonArray();var seen=new HashMap<String,Integer>();var edgeKeys=new HashSet<String>();
        for(var entry:matches) {
            var observation=entry.getAsJsonObject();var prefix=observation.getAsJsonArray("prefix");int previous=-1;
            for(var point:prefix) {
                var n=point.getAsJsonObject();String key=n.get("x")+","+n.get("y")+","+n.get("z");Integer at=seen.get(key);
                if(at==null) {at=nodes.size();var copy=n.deepCopy();copy.addProperty("color",0xFFBE8CFF);copy.addProperty("id",at+1);nodes.add(copy);seen.put(key,at);}
                if(previous>=0 && previous!=at && edgeKeys.add(previous+":"+at)) {var e=new JsonObject();e.addProperty("from",previous);e.addProperty("to",at);e.addProperty("color",0xFFBE8CFF);edges.add(e);}previous=at;
            }
            String key=p.getX()+","+p.getY()+","+p.getZ();Integer tip=seen.get(key);
            if(tip==null) {tip=nodes.size();nodes.add(coord(p));seen.put(key,tip);}
            var node=nodes.get(tip).getAsJsonObject();node.addProperty("id",tip+1);node.addProperty("color",0xFFFFD740);node.addProperty("role","inspected_diffuser");
            if(previous>=0 && previous!=tip && edgeKeys.add(previous+":"+tip)) {var e=new JsonObject();e.addProperty("from",previous);e.addProperty("to",tip);e.addProperty("color",0xFFFFD740);edges.add(e);}
        }
        graph.add("nodes",nodes);graph.add("edges",edges);return graph;
    }
    public static JsonObject failure(String id,String reason) {
        var r=new JsonObject();r.addProperty("request_id",id);r.addProperty("state","failed");r.addProperty("reason",reason);return r;
    }
    private static boolean same(JsonObject o,BlockPos p) {return o.get("x").getAsInt()==p.getX()&&o.get("y").getAsInt()==p.getY()&&o.get("z").getAsInt()==p.getZ();}
    private static JsonObject coord(BlockPos p) {return com.wavy.andynative.perception.EyeRayPerception.coordinate(p);}
    private static void atomicJson(Path file,JsonObject value) throws Exception {
        Files.createDirectories(file.getParent());Path tmp=file.resolveSibling(file.getFileName()+".tmp");
        try {Files.writeString(tmp,value.toString()+"\n");
            try {Files.move(tmp,file,StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);}
            catch(AtomicMoveNotSupportedException unsupported){Files.move(tmp,file,StandardCopyOption.REPLACE_EXISTING);}
        } finally {Files.deleteIfExists(tmp);}
    }
}
