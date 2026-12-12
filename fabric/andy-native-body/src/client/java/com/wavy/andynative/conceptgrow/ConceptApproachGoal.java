package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import java.util.*;
import net.minecraft.util.math.BlockPos;

/** Recognition stays in the concept bank; this describes useful arrival geometry. */
final class ConceptApproachGoal {
    record Target(BlockPos block,double horizontalDistance,double visibleHitDistance,boolean ready) {
        JsonObject json() {
            var out=com.wavy.andynative.conceptpath.ConceptPlan.coord(block);
            out.addProperty("horizontal_distance",horizontalDistance);out.addProperty("visible_hit_distance",visibleHitDistance);
            out.addProperty("within_interaction_stance",ready);return out;
        }
    }
    private final JsonObject rule;
    ConceptApproachGoal(JsonObject rule) {this.rule=rule.deepCopy();}
    String description() {return rule.get("target_name").getAsString();}
    double maximumHorizontalDistance() {return rule.get("max_horizontal_distance").getAsDouble();}
    double maximumHitDistance() {return rule.get("max_visible_hit_distance").getAsDouble();}
    Target observe(JsonObject view) {
        if(view==null || !view.has("eye") || !view.has("blocks"))return null;
        var eye=view.getAsJsonObject("eye");double x=eye.get("x").getAsDouble(),z=eye.get("z").getAsDouble();
        Target nearest=null;
        for(var entry:view.getAsJsonArray("blocks")) {
            var hit=entry.getAsJsonObject();if(!matches(hit)||!hit.has("distance"))continue;
            double distance=hit.get("distance").getAsDouble();if(!Double.isFinite(distance)||distance<0)continue;
            var block=new BlockPos(hit.get("x").getAsInt(),hit.get("y").getAsInt(),hit.get("z").getAsInt());
            double horizontal=Math.hypot(block.getX()+.5-x,block.getZ()+.5-z);
            var target=new Target(block,horizontal,distance,horizontal<=maximumHorizontalDistance() && distance<=maximumHitDistance());
            if(nearest==null || target.ready()&&!nearest.ready()
                || target.ready()==nearest.ready() && (horizontal<nearest.horizontalDistance()
                    || horizontal==nearest.horizontalDistance() && distance<nearest.visibleHitDistance()))nearest=target;
        }
        return nearest;
    }
    boolean matches(JsonObject hit) {
        if(rule.has("source_fluid"))return hit.has("fluid")&&hit.get("fluid").getAsString().equals(rule.get("source_fluid").getAsString())
            &&hit.has("source_fluid")&&hit.get("source_fluid").getAsBoolean();
        if(!hit.has("block"))return false;
        String block=hit.get("block").getAsString();
        for(var suffix:rule.getAsJsonArray("block_suffixes"))if(block.endsWith(suffix.getAsString()))return true;
        return false;
    }
}
