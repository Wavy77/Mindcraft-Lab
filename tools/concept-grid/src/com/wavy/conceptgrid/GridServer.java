package com.wavy.conceptgrid;

import com.sun.net.httpserver.*;
import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import static com.wavy.conceptgrid.Json.obj;
import com.wavy.conceptgrid.GridWorld.*;

/** Loopback-only, JDK-only harness. It has no connection to BODY or the Minecraft server. */
public final class GridServer {
    public static void main(String[] args) throws IOException {
        int port=args.length==0?8773:Integer.parseInt(args[0]);
        var server=HttpServer.create(new InetSocketAddress("127.0.0.1",port),0);
        server.createContext("/",exchange->{
            try{handle(exchange);}catch(IllegalArgumentException e){send(exchange,400,Json.encode(obj("error",e.getMessage())),"application/json");}
            catch(Exception e){e.printStackTrace();send(exchange,500,Json.encode(obj("error","Grid request failed")),"application/json");}
            finally{exchange.close();}
        });
        server.start();System.out.println("Concept Grid: http://127.0.0.1:"+port+" (Ctrl-C to stop)");
    }
    private static void handle(HttpExchange exchange) throws IOException {
        if(!exchange.getRequestMethod().equals("GET")){send(exchange,405,"GET required","text/plain");return;}
        var path=exchange.getRequestURI().getPath();var params=parameters(exchange.getRequestURI().getRawQuery());
        switch(path) {
            case "/api/scenarios" -> send(exchange,200,Json.encode(Scenarios.IDS.stream().map(id->{var s=Scenarios.named(id);return obj("id",id,"title",s.title(),"expected",s.expected(),"world",world(s.world()),"start",pose(s.start()));}).toList()),"application/json");
            case "/api/run" -> {
                var s=Scenarios.named(params.getOrDefault("scenario","open"));var w=s.world();var start=s.start();
                if(params.containsKey("blobs")){
                    w.clearBlobs();var text=params.get("blobs");
                    if(!text.isBlank())for(var entry:text.split(";")){
                        var p=entry.split(",");if(p.length!=4)throw new IllegalArgumentException("Blob format: x,y,sigma,amplitude");
                        w.add(new Blob(Double.parseDouble(p[0]),Double.parseDouble(p[1]),Double.parseDouble(p[2]),Double.parseDouble(p[3])));
                        if(w.blobs().size()>12)throw new IllegalArgumentException("At most 12 blobs");
                    }
                }
                if(params.containsKey("walls")){
                    for(int y=0;y<15;y++)for(int x=0;x<15;x++)w.wall(x,y,false);
                    if(!params.get("walls").isBlank())for(var entry:params.get("walls").split(";")){
                        var p=entry.split(",");if(p.length!=2)throw new IllegalArgumentException("Wall format: x,y");
                        w.wall(Integer.parseInt(p[0]),Integer.parseInt(p[1]),true);
                    }
                }
                if(params.containsKey("agent")){
                    var p=params.get("agent").split(",");if(p.length!=3)throw new IllegalArgumentException("Agent format: x,y,heading");
                    start=new Pose(Integer.parseInt(p[0]),Integer.parseInt(p[1]),Integer.parseInt(p[2]));
                }
                long seed=Long.parseLong(params.getOrDefault("seed","42"));
                String policy=params.getOrDefault("policy","exploration");
                if(!Set.of("exploration","frontier").contains(policy))throw new IllegalArgumentException("Unknown policy");
                var initial=world(w);GridRun sim=policy.equals("exploration")?new GridExploration(w,start,seed,s.vanish()):new GridSimulation(w,start,seed,s.vanish());sim.finish();
                send(exchange,200,Json.encode(obj("schema","concept_grid_v1","scenario",s.id(),"seed",seed,"world",initial,
                    "start",pose(start),"policy",policy,"off_threshold",com.wavy.andynative.conceptcore.ExplorationPolicy.OFF_TRIGGER,
                    "minimum_off_drop",com.wavy.andynative.conceptcore.ExplorationPolicy.MIN_OFF_DROP,
                    "threshold",GridSimulation.THRESHOLD,"state",sim.state(),"reason",sim.reason(),
                    "expanded",sim.expanded(),"route",sim.route().stream().map(GridServer::pose).toList(),
                    "frames",sim.frames().stream().map(GridServer::frame).toList())),"application/json");
            }
            default -> {
                String file=switch(path){case "/","/index.html"->"index.html";case "/app.js"->"app.js";case "/style.css"->"style.css";default->null;};
                if(file==null){send(exchange,404,"Not found","text/plain");return;}
                var type=file.endsWith("js")?"text/javascript":file.endsWith("css")?"text/css":"text/html";
                send(exchange,200,Files.readString(Path.of("public",file)),type);
            }
        }
    }
    static Map<String,Object> world(GridWorld w) {
        var walls=new ArrayList<Object>();for(int y=0;y<15;y++)for(int x=0;x<15;x++)if(w.wall(x,y))walls.add(List.of(x,y));
        return obj("size",15,"walls",walls,"blobs",w.blobs().stream().map(b->obj("x",b.x(),"y",b.y(),"sigma",b.sigma(),"amplitude",b.amplitude())).toList());
    }
    static Map<String,Object> pose(Pose p){return obj("x",p.x(),"y",p.y(),"heading",p.heading());}
    static Map<String,Object> frame(GridSimulation.Frame f) {
        var a=f.attention();
        return obj("phase",f.phase(),"agent",pose(f.agent()),"probe",pose(f.probe()),"tree",f.tree(),
            "activation",f.vision().activation(),"vision",f.vision().rays().stream().map(Ray::value).toList(),
            "rays",f.vision().rays().stream().map(r->List.of(r.endX(),r.endY())).toList(),
            "close",a.close(),"off",a.off(),"confidence",a.confidence(),"current",a.current(),"stalledSeconds",a.stalledSeconds(),
            "reached",a.reached(GridSimulation.MINIMUM_COVERAGE,GridSimulation.THRESHOLD),
            "expanded",f.expanded(),"ms",f.ms(),"branch",f.branch(),"parent",f.parent(),"reason",f.reason());
    }
    private static Map<String,String> parameters(String query) {
        var result=new HashMap<String,String>();if(query==null)return result;
        if(query.length()>16000)throw new IllegalArgumentException("Query too large");
        for(var part:query.split("&")){var p=part.split("=",2);result.put(URLDecoder.decode(p[0],StandardCharsets.UTF_8),p.length==1?"":URLDecoder.decode(p[1],StandardCharsets.UTF_8));}
        return result;
    }
    private static void send(HttpExchange e,int status,String body,String type) throws IOException {
        byte[] bytes=body.getBytes(StandardCharsets.UTF_8);e.getResponseHeaders().set("Content-Type",type+"; charset=utf-8");
        e.getResponseHeaders().set("Cache-Control","no-store");e.getResponseHeaders().set("X-Content-Type-Options","nosniff");
        e.sendResponseHeaders(status,bytes.length);e.getResponseBody().write(bytes);
    }
    private GridServer() {}
}
