package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptProbe;
import java.util.*;
import net.minecraft.util.math.BlockPos;

/** Shared observation adapter. The owner supplies its own body or branch history. */
record ConceptObservation(JsonObject view,Map<String,Double> values,ConceptAttention.State attention) {
    ConceptObservation { view=view.deepCopy();values=Map.copyOf(values); }
    static JsonObject prepare(JsonObject input) {
        var view=input.deepCopy();var features=view.getAsJsonObject("features");
        // Reuse the live bounded patch measurement; do not run a diffuser world probe.
        if(view.has("lava_patch")) {
            var patch=view.getAsJsonObject("lava_patch");var lava=SpatialConcept.named("LAVA_POOL");
            long age=patch.has("observed_at_ms")&&view.has("observed_at_ms")?
                view.get("observed_at_ms").getAsLong()-patch.get("observed_at_ms").getAsLong():Long.MAX_VALUE;
            boolean visible=false;
            if(view.has("blocks"))for(var entry:view.getAsJsonArray("blocks")) {
                var hit=entry.getAsJsonObject();
                if(hit.has("fluid")&&hit.get("fluid").getAsString().contains("lava"))visible=true;
            }
            boolean known=visible&&patch.has("valid")&&patch.get("valid").getAsBoolean()&&age>=-1000&&age<=1500;
            double sources=patch.has("source_blocks")?patch.get("source_blocks").getAsDouble():0;
            double span=patch.has("span_x")&&patch.has("span_z")?Math.min(patch.get("span_x").getAsDouble(),patch.get("span_z").getAsDouble()):0;
            features.addProperty("lava_pool_known",known?1:0);
            features.addProperty("lava_pool_area",Math.min(1,sources/lava.number("area_full_sources")));
            features.addProperty("lava_pool_breadth",Math.max(0,Math.min(1,(span-lava.number("breadth_min_span"))/lava.number("breadth_full_additional"))));
        }
        return view;
    }
    static ConceptObservation current(JsonObject input,ConceptAttention.State attention) {return current(input,attention,null);}
    static ConceptObservation current(JsonObject input,ConceptAttention.State attention,com.wavy.andynative.conceptgrow.PrimitiveConceptAttention primitives) {
        var view=prepare(input);var values=new LinkedHashMap<String,Double>();var features=view.getAsJsonObject("features");
        var raw=ConceptProbe.score(BlockPos.ORIGIN,features);
        values.put("SURFACE",raw.surface());values.put("CAVE",raw.cave());
        if(primitives==null){values.put("LOG",LogConcept.activation(features));values.put("LEAVES",LeavesConcept.activation(features));values.put("WATER",WaterConcept.activation(features));}
        else for(String id:List.of("LOG","LEAVES","WATER"))values.put(id,primitives.activation(id));
        for(var concept:SpatialConcept.all()) {
            if (!concept.id().equals("TREE")) values.put(concept.id(),concept.activation(features));
        }
        return new ConceptObservation(view,values,attention);
    }
    static boolean handles(String name) {
        return Set.of("SURFACE","CAVE","LOG","LEAVES","WATER","UNCERTAINTY","CLOSE","OFF").contains(name)
            || SpatialConcept.optional(name)!=null;
    }
    RouteConcepts.Value evaluate(String name,RouteConcepts.Context c) {
        return switch(name) {
            case "SURFACE" -> SurfaceConcept.evaluate(values.getOrDefault("SURFACE",0.0),values.getOrDefault("CAVE",0.0),c.distance());
            case "CAVE" -> CaveConcept.evaluate(values.getOrDefault("SURFACE",0.0),values.getOrDefault("CAVE",0.0),c.distance());
            case "CLOSE" -> new RouteConcepts.Value(CloseConcept.activation(attention),0,"fresh goal-related regional evidence");
            case "OFF" -> new RouteConcepts.Value(OffConcept.activation(attention),OffConcept.cost(attention,view,c.distance()),"goal-related concepts inhibit OFF; regression adds route cost");
            case "UNCERTAINTY" -> new RouteConcepts.Value(1-SpatialConcept.unit(view,"coverage"),2*(1-SpatialConcept.unit(view,"coverage")),"eye-ray coverage");
            default -> new RouteConcepts.Value(values.getOrDefault(name,0.0),0,"owner-local perceptual evidence");
        };
    }
}
