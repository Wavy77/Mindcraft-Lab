package com.wavy.andynative.record;

import com.google.gson.*;
import java.util.*;

/** Observation markers live on their own layer and never become motor waypoints. */
public final class FrozenExplorationGraph {
    public static final String CHANNEL="diffuser_exploration";
    private FrozenExplorationGraph() {}
    public static JsonObject from(JsonObject archive) {
        var graph=clear(archive.has("dimension")?archive.get("dimension").getAsString():"minecraft:overworld");
        graph.remove("clear");graph.addProperty("frozen",true);
        var nodes=new JsonArray();var edges=new JsonArray();var indices=new LinkedHashMap<String,Integer>();
        var observations=archive.getAsJsonArray("observations");var selected=archive.getAsJsonObject("selection");
        for(var entry:observations) {
            var observation=entry.getAsJsonObject();String key=key(observation);Integer at=indices.get(key);
            if(at==null) {
                at=nodes.size();indices.put(key,at);var node=coordinate(observation);
                node.addProperty("id",at+1);node.addProperty("role","diffuser_observation");
                node.addProperty("traversal_waypoint",false);node.addProperty("inspectable",true);
                node.addProperty("color",0xB07C94B5);node.add("observation_ids",new JsonArray());nodes.add(node);
            }
            nodes.get(at).getAsJsonObject().getAsJsonArray("observation_ids").add(observation.get("observation_id"));
        }
        var seenEdges=new HashSet<String>();
        for(var entry:observations) {
            var observation=entry.getAsJsonObject();Integer previous=null;
            if(observation.has("prefix"))for(var point:observation.getAsJsonArray("prefix")) {
                Integer at=indices.get(key(point.getAsJsonObject()));if(at==null)continue;
                addEdge(edges,seenEdges,previous,at);previous=at;
            }
        }
        if(archive.has("decisions"))for(var entry:archive.getAsJsonArray("decisions")) {
            var d=entry.getAsJsonObject();if(d.has("from")&&d.has("to"))
                addEdge(edges,seenEdges,indices.get(key(d.getAsJsonObject("from"))),indices.get(key(d.getAsJsonObject("to"))));
        }
        if(archive.has("start")) {
            Integer source=indices.get(key(archive.getAsJsonObject("start")));
            if(source!=null)nodes.get(source).getAsJsonObject().addProperty("color",0xFF55E6FF);
        }
        Integer winner=indices.get(key(selected));
        if(winner!=null)nodes.get(winner).getAsJsonObject().addProperty("color",0xFFFFD740);
        graph.add("nodes",nodes);graph.add("edges",edges);return graph;
    }
    private static void addEdge(JsonArray edges,Set<String> seen,Integer from,Integer to) {
        if(from==null || to==null || from.equals(to) || !seen.add(from+":"+to))return;
        var e=new JsonObject();e.addProperty("from",from);e.addProperty("to",to);e.addProperty("color",0x707C94B5);
        e.addProperty("state","frozen_exploration");e.addProperty("label","explored branch");edges.add(e);
    }
    public static JsonObject clear(String dimension) {
        var graph=new JsonObject();graph.addProperty("schema","nodes_and_edges_graph_v1");
        graph.addProperty("channel",CHANNEL);graph.addProperty("dimension",dimension);graph.addProperty("clear",true);return graph;
    }
    private static JsonObject coordinate(JsonObject source) {
        var result=new JsonObject();for(String axis:List.of("x","y","z"))result.add(axis,source.get(axis).deepCopy());return result;
    }
    private static String key(JsonObject p) {return p.get("x")+","+p.get("y")+","+p.get("z");}
}
