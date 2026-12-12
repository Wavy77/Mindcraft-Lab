package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.perception.LavaPatchMeasurement;
import net.minecraft.util.math.BlockPos;

/** Evidence providers decorate an existing eye sample; they never choose a destination or move the eye. */
final class SpatialConceptViews {
    static void enrich(JsonObject view,LavaPatchMeasurement.Field field) {
        for(var concept:SpatialConcept.all()) {
            switch(concept.provider()) {
                case "view_features" -> { /* Already measured by the shared eye sensor. */ }
                case "visible_lava_patch" -> lava(view,field,concept);
                default -> throw new IllegalArgumentException("Missing spatial evidence provider: "+concept.provider());
            }
        }
    }
    private static void lava(JsonObject view,LavaPatchMeasurement.Field field,SpatialConcept rule) {
        BlockPos seed=null;double nearest=Double.POSITIVE_INFINITY;
        for(var entry:view.getAsJsonArray("blocks")) {
            var block=entry.getAsJsonObject();
            if(!block.has("fluid")||!block.get("fluid").getAsString().contains("lava")
                ||!block.has("source_fluid")||!block.get("source_fluid").getAsBoolean())continue;
            double distance=block.has("distance")?block.get("distance").getAsDouble():0;
            if(distance<nearest){nearest=distance;seed=new BlockPos(block.get("x").getAsInt(),block.get("y").getAsInt(),block.get("z").getAsInt());}
        }
        var patch=new JsonObject();patch.addProperty("source","hypothetical_privileged_world_probe");
        patch.addProperty("scope","same_layer_source_lava");
        double area=0,breadth=0;boolean known=view.get("coverage").getAsDouble()>=rule.minimumCoverage();
        if(seed!=null) {
            var measured=LavaPatchMeasurement.measure(field,seed,(int)rule.number("diffuser_measurement_max_sources"));
            known &= !measured.unknown();
            patch.add("seed",com.wavy.andynative.perception.EyeRayPerception.coordinate(seed));
            patch.addProperty("source_blocks",measured.blocks().size());patch.addProperty("span_x",measured.spanX());patch.addProperty("span_z",measured.spanZ());
            patch.addProperty("limited",measured.limited());patch.addProperty("complete",measured.complete());patch.addProperty("examined",measured.examined());
            area=Math.min(1,measured.blocks().size()/rule.number("area_full_sources"));
            breadth=Math.max(0,Math.min(1,(Math.min(measured.spanX(),measured.spanZ())-rule.number("breadth_min_span"))/rule.number("breadth_full_additional")));
        } else {
            patch.addProperty("source_blocks",0);patch.addProperty("span_x",0);patch.addProperty("span_z",0);
        }
        patch.addProperty("valid",known);view.add("lava_patch",patch);
        var features=view.getAsJsonObject("features");
        features.addProperty("lava_pool_known",known?1:0);features.addProperty("lava_pool_coverage",known?view.get("coverage").getAsDouble():0);
        features.addProperty("lava_pool_area",area);features.addProperty("lava_pool_breadth",breadth);
    }
}
