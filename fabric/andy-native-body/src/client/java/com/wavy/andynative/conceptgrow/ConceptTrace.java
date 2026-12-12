package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptPlan;
import com.wavy.andynative.conceptpath.ConceptProbe;
import com.wavy.andynative.conceptpath.ConceptWorld;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Ordered concept updates -> associated motor -> shared boundary rule -> macro phases. */
final class ConceptTrace {
    record Update(BlockPos position,GrowEdge.Skill motor,RouteConcepts.Score score,List<String> changes,long observedNanos,
        DiffuserPerception.State perception) {
        Update(BlockPos p,GrowEdge.Skill motor,RouteConcepts.Score score,List<String> changes,long nanos) {
            this(p,motor,score,changes,nanos,null);
        }
        JsonObject json() {
            var result=ConceptPlan.coord(position); result.addProperty("motor",motor.name());
            result.addProperty("charged_to_route",false);
            if(perception!=null) result.add("diffuser",perception.summary());
            result.add("assessment",score.json()); JsonArray reasons=new JsonArray(); changes.forEach(reasons::add);
            result.add("node_triggers",reasons); return result;
        }
    }
    record Phase(GrowEdge edge,RouteConcepts.Score score,List<String> startTriggers,List<Update> updates) {}
    private record Group(List<GrowEdge> intervals,List<String> triggers,List<Update> updates) {}
    private ConceptTrace() {}

    static List<Phase> plan(GrowEdge raw,GrowEdge previous,RouteConcepts.Score previousScore,
        BlockPos goal,ConceptWorld world,Set<BlockPos> removed,ConceptModel model) {
        return plan(raw,previous,previousScore,goal,world,removed,model,new DiffuserPerception.Trace(java.util.Map.of()));
    }
    static List<Phase> plan(GrowEdge raw,GrowEdge previous,RouteConcepts.Score previousScore,
        BlockPos goal,ConceptWorld world,Set<BlockPos> removed,ConceptModel model,DiffuserPerception.Trace perception) {
        return new Cursor(raw,previous,previousScore,goal,removed,model,perception).run(world);
    }
    /** Completed intervals and grouped phases survive a cooperative yield. */
    static final class Cursor {
        final GrowEdge raw;final BlockPos goal;final ConceptModel model;final DiffuserPerception.Trace perception;
        final ArrayList<ConceptProbe.Sample> samples=new ArrayList<>();final NodeBoundaryRule rule=new NodeBoundaryRule();
        final ArrayList<Group> groups=new ArrayList<>();final ArrayList<GrowEdge> intervals=new ArrayList<>();
        final ArrayList<Update> updates=new ArrayList<>();final ArrayList<Phase> result=new ArrayList<>();
        final Set<BlockPos> removed,seen;List<String> startTriggers=List.of();
        final GrowEdge previous;final RouteConcepts.Score previousScore;
        GrowEdge last;RouteConcepts.Score lastScore;int index=1,groupCursor;boolean grouped;
        Cursor(GrowEdge raw,GrowEdge previous,RouteConcepts.Score previousScore,BlockPos goal,Set<BlockPos> removed,
            ConceptModel model,DiffuserPerception.Trace perception) {
            this.raw=raw;this.previous=previous;this.previousScore=previousScore;this.goal=goal;
            this.removed=Set.copyOf(removed);this.seen=new HashSet<>(removed);this.model=model.observing(perception);this.perception=perception;
            for(var s:raw.evidence())if(samples.isEmpty()||!samples.getLast().position().equals(s.position()))samples.add(s);
            if(samples.size()<2)throw new IllegalArgumentException("skill needs ordered endpoint evidence");
            if(previous!=null)rule.observe(previous);
            last=previous;lastScore=previousScore;
        }
        List<Phase> run(ConceptWorld world) {
            while(index<samples.size()) {
                if(world instanceof GrowWorld w)w.checkpoint();
                var a=samples.get(index-1);var b=samples.get(index);Set<BlockPos> edits=new LinkedHashSet<>();
                for(var block:raw.breaks())if(nearestInterval(block,samples)==index)edits.add(block);
                int dy=b.position().getY()-a.position().getY();
                var interval=new GrowEdge(raw.travel()?GrowEdge.Skill.RUN:raw.skill(),a.position(),b.position(),edits,
                    raw.requiredSupports(),List.of(a,b),0,raw.travel()?Math.max(0,dy):0,raw.travel()?Math.max(0,-dy):0,raw.direction());
                var context=RouteConcepts.context(interval,last,lastScore,goal);
                interval=interval.withSkill(model.motor(context,model.evaluate(context)));
                var score=RouteConcepts.evaluate(interval,last,lastScore,goal,world,seen,model);
                var reasons=rule.observe(interval);
                if(!intervals.isEmpty()&&!reasons.isEmpty()) {
                    groups.add(new Group(List.copyOf(intervals),startTriggers,List.copyOf(updates)));intervals.clear();updates.clear();
                }
                if(intervals.isEmpty())startTriggers=reasons;
                intervals.add(interval);updates.add(new Update(a.position(),interval.skill(),score,reasons,System.nanoTime(),perception.at(b.position())));
                seen.addAll(edits);last=interval;lastScore=score;index++;
            }
            if(!grouped) {
                groups.add(new Group(List.copyOf(intervals),startTriggers,List.copyOf(updates)));
                last=previous;lastScore=previousScore;seen.clear();seen.addAll(removed);grouped=true;
            }
            while(groupCursor<groups.size()) {
                if(world instanceof GrowWorld w)w.checkpoint();
                var group=groups.get(groupCursor);var edge=combine(group.intervals());
                var score=RouteConcepts.evaluate(edge,last,lastScore,goal,world,seen,model);
                result.add(new Phase(edge,score,group.triggers(),group.updates()));seen.addAll(edge.breaks());last=edge;lastScore=score;groupCursor++;
            }
            return List.copyOf(result);
        }
    }
    private static GrowEdge combine(List<GrowEdge> edges) {
        var first=edges.getFirst(); var end=edges.getLast();
        Set<BlockPos> edits=new LinkedHashSet<>(), supports=new LinkedHashSet<>();
        List<ConceptProbe.Sample> evidence=new ArrayList<>(); double rise=0,descent=0;
        for(var edge:edges) {
            edits.addAll(edge.breaks()); supports.addAll(edge.requiredSupports()); rise+=edge.rise(); descent+=edge.descent();
            for(var s:edge.evidence()) if(evidence.isEmpty() || !evidence.getLast().position().equals(s.position())) evidence.add(s);
        }
        return new GrowEdge(first.skill(),first.from(),end.to(),edits,supports,evidence,edges.size()-1,rise,descent,first.direction());
    }
    private static int nearestInterval(BlockPos block,List<ConceptProbe.Sample> samples) {
        int nearest=1; double best=Double.POSITIVE_INFINITY;
        for(int i=1;i<samples.size();i++) {
            BlockPos a=samples.get(i-1).position(),b=samples.get(i).position();
            double dx=b.getX()-a.getX(),dy=b.getY()-a.getY(),dz=b.getZ()-a.getZ();
            double length=dx*dx+dy*dy+dz*dz;
            double t=length==0 ? 0 : Math.max(0,Math.min(1,((block.getX()-a.getX())*dx+(block.getY()-a.getY())*dy+(block.getZ()-a.getZ())*dz)/length));
            double distance=Math.pow(block.getX()-a.getX()-t*dx,2)+Math.pow(block.getY()-a.getY()-t*dy,2)+Math.pow(block.getZ()-a.getZ()-t*dz,2);
            if(distance<best) { best=distance; nearest=i; }
        }
        return nearest;
    }
}
