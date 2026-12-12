package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.ArrayDeque;

/** Presentation clock for real search observations. The search waits while a batch is shown. */
final class SlowConceptPlayback {
    static final long INTERVAL_NANOS=350_000_000L;
    private final ArrayDeque<JsonObject> pending=new ArrayDeque<>();
    private JsonObject before;
    private long nextAt,sequence;
    void beforeAdvance(JsonObject snapshot) { before=snapshot.deepCopy(); }
    void observe(JsonObject sample) { pending.addLast(sample.deepCopy()); }
    boolean ready(long now) { return now>=nextAt; }
    boolean pending() { return !pending.isEmpty(); }
    void clear() { pending.clear(); }
    JsonObject decorate(JsonObject snapshot) {
        snapshot.addProperty("display_mode","slowconcept");
        snapshot.addProperty("exploration_interval_ms",INTERVAL_NANOS/1_000_000L);
        return snapshot;
    }
    JsonObject next(long now) {
        if(!ready(now) || pending.isEmpty()) throw new IllegalStateException("slow exploration frame not due");
        nextAt=now+INTERVAL_NANOS;
        var frame=decorate(before.deepCopy()); var sample=pending.removeFirst();
        sample.addProperty("display_sequence",++sequence); sample.addProperty("executed",false);
        frame.add("exploration",sample); frame.addProperty("exploration_pending",pending.size());
        frame.addProperty("last_decision",sample.has("reason") ? sample.get("reason").getAsString() : "observing candidate concepts and requested motor");
        frame.add("chat_lines",new JsonArray()); frame.add("graph",graph(frame.getAsJsonObject("graph"),sample));
        return frame;
    }
    private static boolean same(JsonObject a,JsonObject b) {
        return a.get("x").equals(b.get("x")) && a.get("y").equals(b.get("y")) && a.get("z").equals(b.get("z"));
    }
    private static JsonObject graph(JsonObject prior,JsonObject sample) {
        var graph=prior.deepCopy(); var nodes=graph.getAsJsonArray("nodes"); var edges=graph.getAsJsonArray("edges");
        var prefix=sample.getAsJsonArray("prefix").deepCopy(); var cursor=sample.getAsJsonObject("to");
        if(cursor!=null && (prefix.isEmpty() || !same(prefix.get(prefix.size()-1).getAsJsonObject(),cursor))) {
            var point=cursor.deepCopy(); point.addProperty("incoming_motor",sample.get("motor").getAsString()); prefix.add(point);
        }
        String event=sample.get("event").getAsString();
        boolean rejected=event.contains("reject") || event.contains("prun") || event.contains("discard");
        int color=rejected ? 0xFFFF675C : 0xFFFFD35A;
        int offset=nodes.size();
        for(int i=0;i<prefix.size();i++) {
            var point=prefix.get(i).getAsJsonObject().deepCopy(); point.addProperty("id",-i-1);
            point.addProperty("color",i==0 ? 0xFF55E6FF : i==prefix.size()-1 ? color : 0xFFBE8CFF);
            point.addProperty("exploration",true); nodes.add(point);
            point.addProperty("role",i==prefix.size()-1 ? "diffuser_tip" : "route_boundary");
            if(i>0) {
                var edge=new JsonObject(); edge.addProperty("from",offset+i-1); edge.addProperty("to",offset+i);
                edge.addProperty("color",rejected && i==prefix.size()-1 ? color : 0xFFFFD35A);
                edge.addProperty("label",point.has("incoming_motor") ? point.get("incoming_motor").getAsString() : "");
                edge.addProperty("state",event); edge.addProperty("exploration",true); edge.addProperty("executed",false); edges.add(edge);
            }
        }
        return graph;
    }
}
