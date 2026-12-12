package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import com.wavy.andynative.conceptcore.AlignmentPolicy;
import com.wavy.andynative.perception.*;
import java.util.*;
import net.minecraft.util.math.*;

/** Owner-local region commitment and a current supported aim point; no stale completion evidence. */
final class GoalCellAttention {
    record Aim(BlockPos cell,Vec3d point,double yaw,double pitch,double confidence,ConceptField.Region region,
        AlignmentPolicy.Signal alignment,int switches,String owner) {
        JsonObject json() {
            var out=new JsonObject();out.addProperty("available",alignment.available());out.add("aim_point",EyeRayPerception.vector(point));
            out.add("world_cell",EyeRayPerception.coordinate(cell));out.addProperty("yaw",yaw);out.addProperty("pitch",pitch);
            out.addProperty("yaw_error",alignment.yawError());out.addProperty("pitch_error",alignment.pitchError());
            out.addProperty("alignment_OFF",alignment.penalty());out.addProperty("OFF",alignment.off());out.addProperty("confidence",confidence);
            out.addProperty("region_switches",switches);out.addProperty("interruption_owner",owner);out.add("region",region.json());return out;
        }
    }
    private ConceptField.Region previous,pending;
    private BlockPos previousCell;
    private long pendingAt;
    private int switches;
    void reset() {previous=null;pending=null;previousCell=null;pendingAt=0;switches=0;}
    static boolean sameRegion(ConceptField.Region a,ConceptField.Region b) {
        if(a==null||b==null)return false;
        // Never identify two disjoint tree crowns by a broad expanded box alone.
        for(var p:a.blocks())for(var q:b.blocks())if(p.getSquaredDistance(q)<=2.25)return true;
        return false;
    }
    Aim observe(SpatialConcept goal,ViewPose pose,JsonObject view,double baseOff,long now,String interruptionOwner) {
        if(goal==null || SpatialConcept.unit(view,"coverage")<goal.minimumCoverage())return null;
        var regions=ConceptField.regions(goal,view);
        var best=regions.stream().max(Comparator.comparingDouble(ConceptField.Region::activation)).orElse(null);
        if(best==null)return null;
        var incumbent=regions.stream().filter(r->sameRegion(previous,r)).max(Comparator.comparingDouble(ConceptField.Region::activation)).orElse(null);
        var chosen=incumbent==null?best:incumbent;
        if(incumbent!=null && !sameRegion(best,incumbent) && AlignmentPolicy.materiallyBetter(best.activation(),incumbent.activation())) {
            if(!sameRegion(pending,best)){pending=best;pendingAt=now;}
            if(now-pendingAt>=AlignmentPolicy.SWITCH_PERSISTENCE_MS){chosen=best;pending=null;}
        } else {pending=null;pendingAt=0;}
        if(previous!=null&&!sameRegion(previous,chosen)){switches++;previousCell=null;}
        previous=chosen;
        // Each distinct block receives one vote. The point is an actual visible hit,
        // rather than an unobserved midpoint between targets or a synthetic future pose.
        var candidates=new LinkedHashMap<BlockPos,Vec3d>();var weights=new HashMap<BlockPos,Double>();
        if(view.has("rays"))for(var entry:view.getAsJsonArray("rays")) {
            var ray=entry.getAsJsonObject();if(!ray.has("block")||!ray.has("hit"))continue;
            var p=ConceptCellAttribution.position(ray.getAsJsonObject("block"));
            if(chosen.blocks().contains(p))candidates.putIfAbsent(p,ConceptCellAttribution.vector(ray.getAsJsonObject("hit")));
        }
        // Old fixtures/recordings may omit per-ray hits; their block hit is still observed evidence.
        for(var entry:view.getAsJsonArray("blocks")) {
            var hit=entry.getAsJsonObject();var p=ConceptCellAttribution.position(hit);
            if(!chosen.blocks().contains(p))continue;
            if(hit.has("hit"))candidates.putIfAbsent(p,ConceptCellAttribution.vector(hit.getAsJsonObject("hit")));
            weights.put(p,goal.relatedWeight(hit)*goal.fieldContext(view));
        }
        if(candidates.isEmpty())return null;
        Vec3d direction=Vec3d.ZERO;
        for(var e:candidates.entrySet())direction=direction.add(e.getValue().subtract(pose.eye()).normalize().multiply(weights.getOrDefault(e.getKey(),0.0)));
        if(direction.lengthSquared()<1e-12)return null;
        var desired=direction.normalize();
        var selected=candidates.entrySet().stream().max(Comparator.comparingDouble(e->e.getValue().subtract(pose.eye()).normalize().dotProduct(desired))).orElseThrow();
        // Retain the same supporting block until another is materially closer to the bearing.
        if(previousCell!=null&&candidates.containsKey(previousCell)) {
            double oldAngle=angle(candidates.get(previousCell).subtract(pose.eye()),desired);
            double newAngle=angle(selected.getValue().subtract(pose.eye()),desired);
            if(oldAngle-newAngle<=AlignmentPolicy.DEADBAND_DEGREES)selected=Map.entry(previousCell,candidates.get(previousCell));
        }
        previousCell=selected.getKey();var delta=selected.getValue().subtract(pose.eye());
        double yaw=Math.toDegrees(Math.atan2(-delta.x,delta.z));
        double pitch=-Math.toDegrees(Math.atan2(delta.y,Math.hypot(delta.x,delta.z)));
        double confidence=SpatialConcept.unit(view,"coverage");
        var signal=AlignmentPolicy.evaluate(baseOff,confidence,yaw-pose.yaw(),pitch-pose.pitch(),true,!interruptionOwner.isEmpty());
        return new Aim(previousCell,selected.getValue(),yaw,pitch,confidence,chosen,signal,switches,interruptionOwner);
    }
    private static double angle(Vec3d a,Vec3d b) {return Math.toDegrees(Math.acos(Math.max(-1,Math.min(1,a.normalize().dotProduct(b.normalize())))));}
}
