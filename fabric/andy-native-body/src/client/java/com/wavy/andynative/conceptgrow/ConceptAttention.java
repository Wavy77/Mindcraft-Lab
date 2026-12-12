package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.conceptcore.ConceptGoalPolicy;
import com.wavy.andynative.perception.ViewPose;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/** Branch-local attended evidence. History guides exploration; only the current field can finish it. */
final class ConceptAttention {
    record State(String concept,BlockPos lead,Vec3d eye,double confidence,double range,
        double close,double off,double stalledSeconds,ConceptField.Region region,boolean current) {
        ConceptGoalPolicy.State dynamics() { return new ConceptGoalPolicy.State(confidence,close,off,stalledSeconds,current); }
        boolean reached() { return dynamics().reached(SpatialConcept.named(concept).minimumCoverage(),SpatialConcept.named(concept).threshold()); }
        double priorityPenalty() { return dynamics().priorityPenalty(); }
        JsonObject json() {
            var out=new JsonObject();out.addProperty("concept",concept);out.addProperty("close_label","CLOSE("+concept+")");
            out.addProperty("CLOSE",close);out.addProperty("OFF",off);out.addProperty("confidence",confidence);
            out.addProperty("completion_threshold",SpatialConcept.named(concept).threshold());out.addProperty("threshold_reached",reached());
            out.addProperty("hint_range",lead==null?-1:range);out.addProperty("selection_penalty",priorityPenalty());
            out.addProperty("stalled_virtual_seconds",stalledSeconds);out.addProperty("current_evidence",current);
            if(lead!=null)out.add("observed_region",com.wavy.andynative.conceptpath.ConceptPlan.coord(lead));
            if(region!=null)out.add("field",region.json());
            out.addProperty("evidence_source","attended_perception_field_and_branch_history");return out;
        }
    }
    static State observe(State old,SpatialConcept concept,ViewPose pose,JsonObject view,long elapsedMs) {
        var seen=ConceptField.strongest(concept,view);double coverage=SpatialConcept.unit(view,"coverage");
        boolean current=seen!=null;
        var region=current?seen:old==null?null:old.region();
        BlockPos lead=region==null?null:region.marker();
        boolean comparable=current && old!=null && old.current() && seen.overlaps(old.region());
        boolean moved=old!=null && pose.eye().squaredDistanceTo(old.eye())>.01;
        // Related concepts (e.g. leaves for TREE) inhibit OFF before CLOSE is sufficient.
        // Regression is only meaningful across observations of the same region.
        double related=view.has("features")?concept.activation(view.getAsJsonObject("features")):0;
        var dynamics=ConceptGoalPolicy.observe(old==null?null:old.dynamics(),current?seen.activation():0,
            related,coverage,current,comparable,moved,elapsedMs);
        double range=lead==null?0:Math.hypot(pose.eye().x-lead.getX()-.5,pose.eye().z-lead.getZ()-.5);
        return new State(concept.id(),lead,pose.eye(),dynamics.confidence(),range,dynamics.close(),dynamics.off(),dynamics.stalledSeconds(),region,current);
    }
    private static double unit(double v) {return Double.isFinite(v)?Math.max(0,Math.min(1,v)):0;}
    private ConceptAttention() {}
}
