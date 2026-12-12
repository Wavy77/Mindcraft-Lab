package com.wavy.andynative.hud;

import com.google.gson.*;
import com.wavy.andynative.protocol.ProtocolEnvelope;
import java.util.*;

/** Catalog-driven immutable publication from IPC to the renderer. */
public final class ConceptActivationTelemetry {
    static final long STALE_NANOS=1_500_000_000L;
    private volatile ConceptHudState received=ConceptHudState.UNAVAILABLE;
    public void accept(ProtocolEnvelope envelope) {accept(envelope,System.nanoTime(),System.currentTimeMillis());}
    void accept(ProtocolEnvelope envelope,long nowNanos,long wallMs) {
        if(!"concept.activation.telemetry".equals(envelope.type()))return;
        try {
            var payload=envelope.payload();
            if(payload.has("context_valid") && !payload.get("context_valid").getAsBoolean()) {received=ConceptHudState.UNAVAILABLE;return;}
            var values=payload.getAsJsonObject("values");
            boolean dynamic=payload.has("catalog");
            var catalog=dynamic ? payload.getAsJsonArray("catalog") : legacyCatalog(values);
            if(catalog.size()>128)throw new IllegalArgumentException("catalog too large");
            // Legacy frames have one shared environmental validity; dynamic rows are independent.
            if(!dynamic && (!bool(payload,"valid") || !unit(number(values,"SURFACE")) || !unit(number(values,"CAVE")))) {
                received=ConceptHudState.UNAVAILABLE;return;
            }
            var observations=payload.has("concept_observations") ? payload.getAsJsonObject("concept_observations") : new JsonObject();
            var rows=new ArrayList<ConceptHudState.Meter>();var ids=new HashSet<String>();
            for(var entry:catalog) {
                try {
                    var definition=entry.getAsJsonObject();String id=definition.get("id").getAsString();
                    if(!"observational".equals(definition.get("kind").getAsString()) || !id.matches("[A-Z][A-Z0-9_]{0,47}") || !ids.add(id))continue;
                    String label=definition.get("label").getAsString();if(label.length()>48)continue;
                    String hex=definition.get("color").getAsString();if(!hex.matches("#[0-9a-fA-F]{6}"))continue;
                    int color=(int)(0xFF000000L|Long.parseLong(hex.substring(1),16));
                    String group=definition.has("evidence") ? definition.get("evidence").getAsString() : "environment";
                    JsonObject evidence=observations.has(id) && observations.get(id).isJsonObject() ? observations.getAsJsonObject(id)
                        : observations.has(group) && observations.get(group).isJsonObject() ? observations.getAsJsonObject(group) : null;
                    if(evidence==null && group.equals("environment"))evidence=payload;
                    double value=number(values,id),coverage=evidence==null?0:number(evidence,"coverage");
                    // Old lava publications omitted per-row coverage but explicitly declared availability.
                    if(!dynamic && evidence!=null && !evidence.has("coverage"))coverage=1;
                    var stamp=evidence==null ? null : evidence.get("observation_at_ms");
                    long age=stamp==null||!stamp.isJsonPrimitive()||!stamp.getAsJsonPrimitive().isNumber() ? Long.MAX_VALUE : wallMs-stamp.getAsLong();
                    boolean valid=evidence!=null && bool(evidence,"valid") && unit(value) && unit(coverage) && coverage>0 && age>=-1000 && age<=1500;
                    if(!dynamic && group.equals("LAVA_SCENARIOS")) {
                        JsonObject lava=observations.has("LAVA_POOL") && observations.get("LAVA_POOL").isJsonObject() ? observations.getAsJsonObject("LAVA_POOL") : null;
                        valid &= lava!=null && bool(lava,"valid") && unit(number(values,"LAVA_POOL"));
                    }
                    String category=definition.has("group") && "internal".equals(definition.get("group").getAsString()) ? "internal" : "observed";
                    rows.add(new ConceptHudState.Meter(id,label,color,unit(value)?value:0,unit(coverage)?coverage:0,valid,
                        valid?nowNanos+(1500-Math.max(0,age))*1_000_000L:0,category));
                } catch(RuntimeException malformedRow) { /* One bad row cannot invalidate unrelated evidence. */ }
            }
            received=new ConceptHudState(rows,nowNanos,rows.stream().anyMatch(m->m.fresh(nowNanos)));
        } catch(RuntimeException malformed) {received=ConceptHudState.UNAVAILABLE;}
    }
    private static JsonArray legacyCatalog(JsonObject values) {
        var result=new JsonArray();
        for(var entry:values.entrySet()) {
            String id=entry.getKey();var d=new JsonObject();d.addProperty("id",id);d.addProperty("kind","observational");
            d.addProperty("label",id.replace('_',' '));
            d.addProperty("color",id.equals("SURFACE")?"#5DCB82":id.equals("CAVE")?"#B09BDF":"#FF9C48");
            String evidence=id.equals("LAVA_POOL")?id:Set.of("SURFACEPOOL","BURIEDPOOL","OPEN","WALL","FLOWDANGER","ISOLATED").contains(id)?"LAVA_SCENARIOS":"environment";
            d.addProperty("evidence",evidence);result.add(d);
        }return result;
    }
    public ConceptHudState snapshot(boolean bodyConnected) {return snapshot(bodyConnected,System.nanoTime());}
    ConceptHudState snapshot(boolean bodyConnected,long now) {
        var current=received;
        var rows=current.meters().stream().map(m->new ConceptHudState.Meter(m.id(),m.label(),m.color(),m.value(),m.coverage(),bodyConnected&&m.fresh(now),m.expiresNanos(),m.group())).toList();
        return new ConceptHudState(rows,current.receivedNanos(),rows.stream().anyMatch(ConceptHudState.Meter::available));
    }
    private static boolean bool(JsonObject object,String key) {return object.has(key)&&object.get(key).isJsonPrimitive()&&object.get(key).getAsBoolean();}
    private static double number(JsonObject object,String key) {return object.has(key)&&object.get(key).isJsonPrimitive()&&object.get(key).getAsJsonPrimitive().isNumber()?object.get(key).getAsDouble():Double.NaN;}
    private static boolean unit(double value) {return Double.isFinite(value)&&value>=0&&value<=1;}
}
