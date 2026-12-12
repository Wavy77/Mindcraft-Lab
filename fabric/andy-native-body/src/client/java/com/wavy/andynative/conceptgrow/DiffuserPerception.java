package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.perception.ViewPose;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Immutable per-branch observer. Sensor snapshots may be shared; temporal activation never is. */
final class DiffuserPerception {
    record Values(double log,double leaves,double water,double tree,double surface,double cave) {}
    record State(ViewPose pose,JsonObject view,Values values,long virtualMs,Map<String,Double> spatialValues,ConceptAttention.State attention) {
        State { view=view.deepCopy();spatialValues=Map.copyOf(spatialValues); }
        State(ViewPose pose,JsonObject view,Values values,long virtualMs){this(pose,view,values,virtualMs,Map.of(),null);}
        State(ViewPose pose,JsonObject view,Values values,long virtualMs,Map<String,Double> spatialValues){this(pose,view,values,virtualMs,spatialValues,null);}
        State attend(SpatialConcept concept) {
            return new State(pose,view,values,virtualMs,spatialValues,
                ConceptAttention.observe(null,concept,pose,view,0));
        }
        double activation(SpatialConcept concept){return spatialValues.getOrDefault(concept.id(),0.0);}
        boolean qualifies(SpatialConcept concept){return view.get("coverage").getAsDouble()>=concept.minimumCoverage() && activation(concept)>=concept.threshold();}
        State advance(ViewPose next,JsonObject sample,long elapsedMs) {
            return observe(this,next,sample,elapsedMs);
        }
        JsonObject summary() {
            var result=new JsonObject();result.addProperty("source_sample_id",view.get("sample_id").getAsLong());
            result.addProperty("hypothetical",true);result.addProperty("virtual_ms",virtualMs);
            result.add("eye",view.get("eye").deepCopy());result.addProperty("yaw",pose.yaw());result.addProperty("pitch",pose.pitch());
            result.addProperty("coverage",view.get("coverage").getAsDouble());result.addProperty("ray_count",49);
            var activations=new JsonObject();spatialValues.forEach(activations::addProperty);result.add("spatial_concepts",activations);
            if(attention!=null) result.add("attention",attention.json());
            return result;
        }
        String signature() { return pose.toString()+values.toString()+new java.util.TreeMap<>(spatialValues)+String.valueOf(attention); }
        boolean treeQualifies() {
            return qualifies(SpatialConcept.named("TREE"));
        }
    }
    record Trace(Map<BlockPos,State> states) {
        Trace { states=Map.copyOf(states); }
        State at(BlockPos p) { return states.get(p); }
    }
    static State observe(State previous,ViewPose pose,JsonObject view,long elapsedMs) {
        var f=view.getAsJsonObject("features"); long elapsed=previous==null ? 0 : Math.max(0,elapsedMs);
        Values old=previous==null ? new Values(0,0,0,0,0,0) : previous.values();
        double decay=Math.exp(-elapsed/1500.0);
        double log=latch(LogConcept.activation(f),old.log(),decay);
        double leaves=latch(LeavesConcept.activation(f),old.leaves(),decay);
        double water=latch(WaterConcept.activation(f),old.water(),decay);
        var raw=com.wavy.andynative.conceptpath.ConceptProbe.score(BlockPos.ORIGIN,f);
        double surface=smooth(raw.surface(),old.surface(),elapsed),cave=smooth(raw.cave(),old.cave(),elapsed);
        var spatial=new LinkedHashMap<String,Double>();var features=f.deepCopy();
        features.addProperty("log",log);features.addProperty("leaves",leaves);features.addProperty("water",water);
        for(var concept:SpatialConcept.all()) {
            double value=concept.activation(features),before=previous==null?0:previous.activation(concept);
            spatial.put(concept.id(),concept.latched()?latch(value,before,decay):smooth(value,before,elapsed));
        }
        var attention=previous==null || previous.attention()==null ? null : ConceptAttention.observe(previous.attention(),
            SpatialConcept.named(previous.attention().concept()),pose,view,elapsed);
        return new State(pose,view,new Values(log,leaves,water,spatial.getOrDefault("TREE",0.0),surface,cave),
            (previous==null ? 0 : previous.virtualMs())+elapsed,spatial,attention);
    }
    private static double latch(double raw,double old,double decay) {
        return com.wavy.andynative.conceptcore.ConceptGoalPolicy.latch(raw,old,decay);
    }
    private static double smooth(double raw,double old,long elapsed) {
        return com.wavy.andynative.conceptcore.ConceptGoalPolicy.smooth(raw,old,elapsed);
    }
    static GrowEdge dense(GrowEdge edge,GrowWorld world) {
        var samples=new java.util.ArrayList<com.wavy.andynative.conceptpath.ConceptProbe.Sample>();
        samples.add(edge.evidence().getFirst());
        for(int at=1;at<edge.evidence().size();at++) {
            var a=edge.evidence().get(at-1).position();var b=edge.evidence().get(at).position();
            int n=Math.max(Math.abs(b.getY()-a.getY()),Math.max(Math.abs(b.getX()-a.getX()),Math.abs(b.getZ()-a.getZ())));
            for(int i=1;i<n;i++) {
                double t=i/(double)n;
                var p=new BlockPos((int)Math.round(a.getX()+t*(b.getX()-a.getX())),
                    (int)Math.round(a.getY()+t*(b.getY()-a.getY())),(int)Math.round(a.getZ()+t*(b.getZ()-a.getZ())));
                samples.add(com.wavy.andynative.conceptpath.ConceptProbe.at(world,p));
            }
            samples.add(edge.evidence().get(at));
        }
        return new GrowEdge(edge.skill(),edge.from(),edge.to(),edge.breaks(),edge.requiredSupports(),samples,
            edge.conceptChanges(),edge.rise(),edge.descent(),edge.direction());
    }
    /** Only visual observation spacing changes. The edge's full collision corridor is already validated. */
    static GrowEdge spaced(GrowEdge edge,GrowWorld world,long seed) {
        var random=new java.util.Random(seed^edge.from().asLong()^Long.rotateLeft(edge.to().asLong(),17));
        var samples=new java.util.ArrayList<com.wavy.andynative.conceptpath.ConceptProbe.Sample>();
        samples.add(edge.evidence().getFirst());
        double travelled=0,nextDistance=2+random.nextDouble()*2,nextMs=500+random.nextInt(501);
        BlockPos previous=edge.from();
        for(int at=1;at<edge.evidence().size();at++) {
            var a=edge.evidence().get(at-1).position();var b=edge.evidence().get(at).position();
            int n=Math.max(Math.abs(b.getY()-a.getY()),Math.max(Math.abs(b.getX()-a.getX()),Math.abs(b.getZ()-a.getZ())));
            for(int i=1;i<=n;i++) {
                double t=i/(double)n;
                var p=new BlockPos((int)Math.round(a.getX()+t*(b.getX()-a.getX())),
                    (int)Math.round(a.getY()+t*(b.getY()-a.getY())),(int)Math.round(a.getZ()+t*(b.getZ()-a.getZ())));
                travelled+=Math.sqrt(previous.getSquaredDistance(p));
                boolean elevation=p.getY()!=previous.getY();previous=p;
                if(travelled>=nextDistance || travelled/4.3*1000>=nextMs || elevation || p.equals(edge.to())) {
                    samples.add(p.equals(b) ? edge.evidence().get(at) : com.wavy.andynative.conceptpath.ConceptProbe.at(world,p));
                    travelled=0;nextDistance=2+random.nextDouble()*2;nextMs=500+random.nextInt(501);
                }
            }
        }
        return new GrowEdge(edge.skill(),edge.from(),edge.to(),edge.breaks(),edge.requiredSupports(),samples,
            edge.conceptChanges(),edge.rise(),edge.descent(),edge.direction());
    }
    static Trace trace(GrowWorld world,State parent,GrowEdge edge,Set<BlockPos> removed,Set<BlockPos> placed) {
        return trace(world,parent,edge,removed,placed,state->{});
    }
    static Trace trace(GrowWorld world,State parent,GrowEdge edge,Set<BlockPos> removed,Set<BlockPos> placed,
        java.util.function.Consumer<State> observed) {
        return trace(world,parent,edge,removed,placed,observed,false,false);
    }
    static Trace trace(GrowWorld world,State parent,GrowEdge edge,Set<BlockPos> removed,Set<BlockPos> placed,
        java.util.function.Consumer<State> observed,boolean travelClock,boolean motorChanged) {
        return new Cursor(parent,edge,removed,placed,observed,travelClock,motorChanged).run(world);
    }
    /** A proposal owns this cursor across tick slices; temporal history advances once per actual sample. */
    static final class Cursor {
        private final State parent;private final GrowEdge edge;
        private final java.util.function.Consumer<State> observed;private final boolean travelClock,motorChanged;
        private final java.util.function.Predicate<State> terminal;
        private final LinkedHashMap<BlockPos,State> states=new LinkedHashMap<>();
        private final java.util.HashSet<BlockPos> edits,additions;
        private State state;private BlockPos previous;private int index;private boolean started,checkPending,stopped;
        Cursor(State parent,GrowEdge edge,Set<BlockPos> removed,Set<BlockPos> placed,
            java.util.function.Consumer<State> observed,boolean travelClock,boolean motorChanged) {
            this(parent,edge,removed,placed,observed,travelClock,motorChanged,null);
        }
        Cursor(State parent,GrowEdge edge,Set<BlockPos> removed,Set<BlockPos> placed,
            java.util.function.Consumer<State> observed,boolean travelClock,boolean motorChanged,java.util.function.Predicate<State> terminal) {
            this.parent=parent;this.state=parent;this.edge=edge;this.observed=observed;
            this.travelClock=travelClock;this.motorChanged=motorChanged;this.terminal=terminal;
            edits=new java.util.HashSet<>(removed);additions=new java.util.HashSet<>(placed);previous=edge.from();
        }
        int sampleCursor() { return index; }
        GrowEdge prefix() {
            if(!stopped)return edge;
            var samples=new java.util.ArrayList<com.wavy.andynative.conceptpath.ConceptProbe.Sample>();int rise=0,descent=0;
            for(var sample:edge.evidence()) {
                if(!samples.isEmpty()){int dy=sample.position().getY()-samples.getLast().position().getY();rise+=Math.max(0,dy);descent+=Math.max(0,-dy);}
                samples.add(sample);if(sample.position().equals(previous))break;
            }
            return new GrowEdge(edge.skill(),edge.from(),previous,edge.breaks(),edge.requiredSupports(),samples,edge.conceptChanges(),rise,descent,edge.direction());
        }
        Trace run(GrowWorld world) {
            if(parent==null)return new Trace(states);
            if(!started) {
                world.checkpoint();var pose=parent.pose().towards(edge.from(),edge.to(),edge.from());
                if(motorChanged || !pose.equals(parent.pose()))state=parent.advance(pose,world.observe(pose,Set.copyOf(edits),Set.copyOf(additions)),travelClock?250:500);
                states.put(edge.from(),state);started=true;checkPending=true;observed.accept(state);
            }
            while(true) {
                if(checkPending){
                    world.checkpoint();
                    if(terminal!=null&&terminal.test(state)){stopped=true;return new Trace(states);}
                    checkPending=false;
                }
                if(index>=edge.evidence().size())return new Trace(states);
                world.checkpoint();var p=edge.evidence().get(index).position();
                if(p.equals(previous)){index++;continue;}
                for(var block:edge.breaks())if(block.getSquaredDistance(p)<=2)edits.add(block);
                if(edge.skill()==GrowEdge.Skill.BRIDGE)for(var block:edge.requiredSupports())if(block.getSquaredDistance(p.down())<=1)additions.add(block);
                var pose=state.pose().towards(edge.from(),edge.to(),p);
                long elapsed=Math.max(travelClock?1:500,Math.round(Math.sqrt(previous.getSquaredDistance(p))/4.3*1000));
                var next=state.advance(pose,world.observe(pose,Set.copyOf(edits),Set.copyOf(additions)),elapsed);
                state=next;states.put(p,state);previous=p;index++;checkPending=true;observed.accept(state);
            }
        }
    }
}
