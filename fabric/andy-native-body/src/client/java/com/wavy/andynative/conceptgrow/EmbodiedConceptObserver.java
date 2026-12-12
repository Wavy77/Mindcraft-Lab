package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptcore.AlignmentPolicy;
import com.wavy.andynative.conceptpath.ConceptPlan;
import com.wavy.andynative.perception.ViewPose;
import com.wavy.andynative.conceptpath.ConceptProbe;
import com.wavy.andynative.control.MotorSnapshot;
import java.util.*;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;

/** Andy's persistent activation owner, independent of all diffuser instances. */
public final class EmbodiedConceptObserver {
    private final com.wavy.andynative.conceptgrow.PrimitiveConceptAttention primitives=new com.wavy.andynative.conceptgrow.PrimitiveConceptAttention();
    public JsonObject primitiveControl(JsonObject input,long now){
        String operation=input.has("operation")?input.get("operation").getAsString():"status";
        switch(operation){
            case "status" -> {}
            case "set_exploration" -> {if(!input.has("intensity")||!input.get("intensity").isJsonPrimitive()||!input.getAsJsonPrimitive("intensity").isNumber())throw new IllegalArgumentException("numeric intensity required");primitives.intensity(input.get("intensity").getAsDouble());}
            case "request" -> {var w=input.getAsJsonObject("weights");long ttl=input.has("ttl_ms")?input.get("ttl_ms").getAsLong():5000;if(ttl<100||ttl>60000)throw new IllegalArgumentException("ttl_ms must be 100..60000");
                primitives.request(input.get("owner").getAsString(),input.get("concept_id").getAsString(),weight(w,"existence"),weight(w,"closeness"),weight(w,"quantity"),input.has("range")?input.get("range").getAsDouble():8,input.has("saturation")?input.get("saturation").getAsDouble():8,now+ttl);}
            case "release" -> primitives.release(input.get("owner").getAsString());
            default -> throw new IllegalArgumentException("unknown concept attention operation");
        }return primitives.status();
    }
    private static double weight(JsonObject weights,String key){if(!weights.has(key))return 0;var v=weights.get(key);if(!v.isJsonPrimitive()||!v.getAsJsonPrimitive().isNumber())throw new IllegalArgumentException("numeric feature weights required");return v.getAsDouble();}

    private final ConceptModel model=ConceptModel.defaults().withVisualNames().withAttention();
    private BlockPos previousFeet;
    private Vec3d previousPosition;
    private double uphillLength,downhillLength;
    private GrowEdge previousEdge;
    private RouteConcepts.Score previousScore;
    private ConceptAttention.State attention;
    private SpatialConcept goal;
    private String context="";
    private long lastMs,revision;
    private JsonObject snapshot=new JsonObject(),lastView=new JsonObject();
    private JsonObject graphletPublication = new JsonObject();
    private ViewPose lastPose;
    private final GoalCellAttention cellAttention=new GoalCellAttention();
    private GoalCellAttention.Aim aim;
    private BlockPos treeSearchTarget;
    private JsonArray treeArrivalCells;
    private final LearnedArrival learnedArrival = new LearnedArrival();
    private boolean learnedArrivalActive;
    private String interruptionOwner="";
    private boolean alignmentEnabled=true;
    private TreeHarvestSettings treeSettings;
    private final ObservedTerrainConcepts terrainConcepts=new ObservedTerrainConcepts();
    private boolean worksiteGoalActive,waterTaskActive;
    public void waterTask(boolean active){waterTaskActive=active;}
    public void worksiteGoal(boolean active){worksiteGoalActive=active;}
    public List<ObservedTerrainConcepts.Cell> terrainCells(long now){return fresh(now)?terrainConcepts.cells():List.of();}
    public long currentObservationAt(){return lastMs;}
    public WorksiteHeading.State worksiteHeading(){return terrainConcepts.heading();}
    public void treeSettings(TreeHarvestSettings settings){treeSettings=settings;}
    public boolean treeSearchReady(long now){return fresh(now)&&attention!=null&&attention.current()
        &&attention.confidence()>=SpatialConcept.named("TREE").minimumCoverage()
        &&attention.close()>=(treeSettings==null?.65:treeSettings.searchThreshold());}
    public JsonObject currentView(){return view();}
    public net.minecraft.util.math.Box treeRegion(long now){return fresh(now)&&attention!=null&&attention.current()&&attention.region()!=null?attention.region().bounds():null;}
    public long observationRevision(){return revision;}
    public double currentClose() { return currentClose(System.currentTimeMillis()); }
    double currentClose(long now) {
        if (!learnedArrivalActive) return CloseConcept.activation(attention);
        var sample = learnedArrival.current(now);
        return sample != null && fresh(now) ? sample.activation() : 0;
    }
    public void alignmentEnabled(boolean enabled) {alignmentEnabled=enabled;}
    public void interruptionOwner(String owner) {interruptionOwner=owner==null?"":owner;}
    void treeSearchTarget(BlockPos target) {
        if (!java.util.Objects.equals(treeSearchTarget, target)) treeSearchTarget(target, null);
    }
    void treeSearchTarget(BlockPos target, JsonArray cells) {
        treeSearchTarget = target;
        treeArrivalCells = cells;
        updateArrivalTarget();
    }
    void learnedArrivalActive(boolean active) {
        learnedArrivalActive = active;
        updateArrivalTarget();
    }
    private void updateArrivalTarget() {
        var selected = hasTreeSearchTarget() ? treeSearchTarget : aim == null ? null : aim.cell();
        learnedArrival.target(learnedArrivalActive ? selected : null,
            learnedArrivalActive && hasTreeSearchTarget() ? treeArrivalCells : null);
    }
    double learnedArrivalThreshold() { return treeSettings == null ? .40 : treeSettings.learnedArrivalThreshold(); }
    boolean usesLearnedArrival() { return learnedArrivalActive; }
    double arrivalThreshold(SpatialConcept concept) {
        if (learnedArrivalActive) return learnedArrivalThreshold();
        return concept.id().equals("TREE") && treeSettings != null ? treeSettings.arrivalThreshold() : concept.threshold();
    }
    JsonObject learnedArrivalStatus(long now) { return learnedArrival.status(now, learnedArrivalThreshold()); }
    boolean hasTreeSearchTarget() { return treeSearchTarget != null && goal != null && goal.id().equals("TREE"); }

    public void goal(String name) {
        var next=name==null?null:SpatialConcept.named(name);
        if(goal==next)return;
        goal=next;attention=null;cellAttention.reset();aim=null;
        updateArrivalTarget();
    }
    public void reset() {
        previousFeet=null;previousPosition=null;uphillLength=downhillLength=0;
        previousEdge=null;previousScore=null;attention=null;goal=null;
        context="";lastMs=0;snapshot=new JsonObject();lastView=new JsonObject();lastPose=null;graphletPublication=new JsonObject();
        treeSearchTarget = null; treeArrivalCells = null;
        learnedArrivalActive(false);
        cellAttention.reset();aim=null;
        terrainConcepts.clear();primitives.resetEvidence();worksiteGoalActive=false;waterTaskActive=false;
    }
    public void observe(String nextContext,BlockPos feet,ViewPose pose,JsonObject view,MotorSnapshot controls,long now) {
        observe(nextContext,feet,pose,view,controls,"",null,now);
    }
    public void observe(String nextContext,BlockPos feet,ViewPose pose,JsonObject view,MotorSnapshot controls,
        String skillHint,BlockPos attacked,long now) {
        if(!context.equals(nextContext)) {if(!context.isEmpty())reset();context=nextContext;}
        var from=previousFeet==null?feet:previousFeet;
        var position=pose.eye().add(0,-pose.eyeHeight(),0);
        double dy=previousPosition==null?0:position.y-previousPosition.y;
        double distance=previousPosition==null?0:position.distanceTo(previousPosition);
        var skill=controls.attack()?(pose.pitch()>60?GrowEdge.Skill.DIG_DOWN:pose.pitch()<-60?GrowEdge.Skill.DIG_UP:GrowEdge.Skill.DIG_SIDE)
            :controls.use()?GrowEdge.Skill.PLACE:dy>.005?GrowEdge.Skill.ASCENDING:GrowEdge.Skill.RUN;
        if(!skillHint.isEmpty())try{skill=GrowEdge.Skill.valueOf(skillHint);}catch(IllegalArgumentException ignored){}
        if(distance>.02) {
            uphillLength=dy>.005?uphillLength+distance:0;
            downhillLength=dy<-.005?downhillLength+distance:0;
        }
        if(!controls.forward()&&!controls.backward()&&!controls.jump()&&distance<.005)uphillLength=downhillLength=0;
        var sample=ConceptProbe.score(feet,view.getAsJsonObject("features"));
        var edge=new GrowEdge(skill,from,feet,controls.attack()&&attacked!=null?Set.of(attacked):Set.of(),
            skill==GrowEdge.Skill.BRIDGE?Set.of(feet.down()):Set.of(),List.of(sample),0,Math.max(0,dy),Math.max(0,-dy));
        var basic=RouteConcepts.context(edge,previousEdge,previousScore,null);
        var context=new RouteConcepts.Context(edge,previousEdge,previousScore,null,distance,basic.surface(),basic.cave(),
            basic.confidence(),basic.tunnel(),uphillLength,downhillLength);
        observeEdge(edge,pose,view,now,context);
        previousFeet=feet.toImmutable();previousPosition=position;
    }
    void observeEdge(GrowEdge edge,ViewPose pose,JsonObject view,long now) {
        observeEdge(edge,pose,view,now,RouteConcepts.context(edge,previousEdge,previousScore,null));
    }
    private void observeEdge(GrowEdge edge,ViewPose pose,JsonObject view,long now,RouteConcepts.Context context) {
        view=ConceptObservation.prepare(view);lastView=view.deepCopy();lastPose=pose;
        primitives.task(goal==null?null:goal.id(),waterTaskActive,now);primitives.observe(view,now);
        // Shared sensory IDs remain untouched. Only admitted primitive outputs enter concept composition.
        var conceptView=view.deepCopy();var conceptFeatures=conceptView.getAsJsonObject("features");
        conceptFeatures.addProperty("log",primitives.activation("LOG"));conceptFeatures.addProperty("leaves",primitives.activation("LEAVES"));conceptFeatures.addProperty("water",primitives.activation("WATER"));
        terrainConcepts.observe(pose,view,now);
        long elapsed=lastMs==0?0:Math.max(0,now-lastMs);
        attention=goal==null?null:ConceptAttention.observe(attention,goal,pose,conceptView,elapsed);
        var current=ConceptObservation.current(conceptView,attention,primitives);
        if(attention!=null && attention.lead()!=null)context=new RouteConcepts.Context(context.edge(),context.previous(),context.previousScore(),
            attention.lead(),context.distance(),context.surface(),context.cave(),context.confidence(),context.tunnel(),context.uphillLength(),context.downhillLength());
        var values=model.observing(p->current).evaluate(context);
        String owner=interruptionOwner;
        if(owner.isEmpty() && !edge.travel())owner=edge.skill().name();
        aim=cellAttention.observe(goal,pose,conceptView,attention==null?0:attention.off(),now,owner);
        updateArrivalTarget();
        if(alignmentEnabled && aim!=null)values.put("OFF",new RouteConcepts.Value(aim.alignment().off(),
            values.get("OFF").cost(),"goal-related evidence plus crosshair alignment"));
        var feet=pose.eye().add(0,-pose.eyeHeight(),0);
        var local=terrainConcepts.cells().stream().filter(c->c.block().getX()==(int)Math.floor(feet.x)
            &&c.block().getZ()==(int)Math.floor(feet.z)&&Math.abs(c.feet().y-feet.y)<.15).findFirst().orElse(null);
        if(local!=null&&local.contextKnown()) {
            values.put("SURFACE",new RouteConcepts.Value(local.surface(),0,"surface context of the observed ground at actual feet"));
            values.put("CAVE",new RouteConcepts.Value(local.cave(),0,"enclosure context of the observed ground at actual feet"));
        }
        values.put("ELEVATION",new RouteConcepts.Value(local==null?0:local.elevation(),0,"observed local height variation, not motor ascent"));
        values.put("EDGE",new RouteConcepts.Value(local==null?0:local.edge(),0,"nearby observed ground support boundary"));
        values.put("DIGSITE",new RouteConcepts.Value(local==null?0:local.score(),0,"worksite evidence at actual feet only"));
        values.put("GOAL",new RouteConcepts.Value(worksiteGoalActive&&local!=null&&local.eligible()?local.score():0,0,"active dig worksite goal at actual feet"));
        if(worksiteGoalActive)values.put("OFF",new RouteConcepts.Value(terrainConcepts.heading().off(),0,"actual facing edge and observed forward support"));
        previousScore=new RouteConcepts.Score(0,values,context.uphillLength(),context.downhillLength());
        previousEdge=edge;
        lastMs=now;
        snapshot=new JsonObject();snapshot.addProperty("schema","andy_embodied_concepts_v1");
        snapshot.addProperty("valid",view.has("valid")&&view.get("valid").getAsBoolean()&&SpatialConcept.unit(view,"coverage")>0);
        snapshot.addProperty("observation_at_ms",now);snapshot.addProperty("revision",++revision);
        snapshot.addProperty("coverage",SpatialConcept.unit(view,"coverage"));snapshot.addProperty("owner","andy");
        snapshot.addProperty("hypothetical",false);
        var activations=new JsonObject();var costs=new JsonObject();
        values.forEach((name,value)->{activations.addProperty(name,value.activation());costs.addProperty(name,value.cost());});
        snapshot.add("values",activations);snapshot.add("costs",costs);
        var observations=new JsonObject();
        for(String id:List.of("EDGE","ELEVATION","DIGSITE","GOAL","OFF")) {
            var observed=local;
            var o=new JsonObject();boolean valid=observed!=null&&observed.known()>=com.wavy.andynative.conceptcore.DigWorksitePolicy.MIN_KNOWN
                &&(!id.equals("DIGSITE")&&!id.equals("GOAL")||observed.contextKnown());
            boolean positiveGeometry=observed!=null&&(id.equals("EDGE")&&observed.edge()>0||id.equals("ELEVATION")&&observed.elevation()>0);
            valid|=positiveGeometry;
            o.addProperty("valid",valid);o.addProperty("coverage",positiveGeometry?1:valid?observed.known():0);o.addProperty("observation_at_ms",now);
            if(id.equals("OFF")&&worksiteGoalActive){o.addProperty("valid",terrainConcepts.heading().coverage()>0);o.addProperty("coverage",terrainConcepts.heading().coverage());}
            if(!id.equals("OFF")||worksiteGoalActive)observations.add(id,o);
        }
        snapshot.add("concept_observations",observations);
        snapshot.add("terrain_cells",terrainConcepts.json());
        if(worksiteGoalActive)snapshot.addProperty("goal_context","DIG_WORKSITE");
        snapshot.addProperty("alignment_enabled",alignmentEnabled);
        snapshot.addProperty("base_OFF",worksiteGoalActive?terrainConcepts.heading().off():attention==null?0:attention.off());
        var alignment=aim==null?new JsonObject():aim.json();
        if(aim==null)alignment.addProperty("available",false);
        snapshot.add("alignment",alignment);
        snapshot.add("cell_attribution",ConceptCellAttribution.publish(view,this.context,
            aim==null?null:aim.region(),goal,terrainConcepts.cells(),worksiteGoalActive,primitives));
        if(goal!=null) {snapshot.addProperty("goal_concept",goal.id());snapshot.add("attention",attention.json());}
    }
    public void acceptGraphletActivation(JsonObject publication, long contextId) {
        graphletPublication = publication.has("context_id") && !publication.get("context_id").isJsonNull()
            && publication.get("context_id").getAsLong() == contextId ? publication : new JsonObject();
        learnedArrival.accept(graphletPublication.getAsJsonObject("learned_arrival"));
    }

    public JsonObject snapshot() { return snapshot(System.currentTimeMillis()); }

    JsonObject snapshot(long now) {
        var out=snapshot.deepCopy();
        if (hasTreeSearchTarget()) out.add("tree_search_target", ConceptPlan.coord(treeSearchTarget));
        if (learnedArrivalActive) {
            out.add("learned_arrival", learnedArrivalStatus(now));
            var target = learnedArrival.target();
            if (target != null) out.add("learned_arrival_target", target);
            if (out.has("values")) {
                var sample = learnedArrival.current(now);
                var evidence = new JsonObject();
                boolean valid = sample != null && fresh(now);
                evidence.addProperty("valid", valid);
                evidence.addProperty("coverage", valid ? out.get("coverage").getAsDouble() : 0);
                if (valid) evidence.addProperty("observation_at_ms", sample.at());
                evidence.addProperty("reason", valid ? "Learned Close · selected navigation target" : "Waiting for learned Close evidence");
                out.getAsJsonObject("concept_observations").add("CLOSE", evidence);
                out.getAsJsonObject("values").addProperty("CLOSE", currentClose(now));
            }
        }
        if (goal != null && out.has("attention")) {
            var a = out.getAsJsonObject("attention");
            a.addProperty("completion_threshold", arrivalThreshold(goal));
            a.addProperty("threshold_reached", reached(now));
            if (learnedArrivalActive) {
                a.addProperty("regional_close", a.get("CLOSE").getAsDouble());
                a.addProperty("CLOSE", currentClose(now));
                a.addProperty("close_label", "Learned Close");
            }
        }
        addPrimitives(out);
        if (graphletPublication.has("concept_observations") && graphletPublication.has("values")) {
            var sourceValues = graphletPublication.getAsJsonObject("values");
            var sourceObservations = graphletPublication.getAsJsonObject("concept_observations");
            for (var entry : sourceObservations.entrySet()) {
                var evidence = entry.getValue().getAsJsonObject();
                if (!evidence.has("source") || !"graphlet".equals(evidence.get("source").getAsString())) continue;
                var stamp = evidence.get("observation_at_ms");
                var age = stamp == null || stamp.isJsonNull() ? Long.MAX_VALUE : now - stamp.getAsLong();
                var observation = evidence.deepCopy();
                var valid = age >= -1000 && age <= 1500 && evidence.get("valid").getAsBoolean();
                if (!valid) {
                    observation.addProperty("valid", false);
                    observation.addProperty("state", "muted");
                }
                var id = entry.getKey();
                out.getAsJsonObject("values").addProperty(id, valid ? sourceValues.get(id).getAsDouble() : 0);
                out.getAsJsonObject("concept_observations").add(id, observation);
            }
        }
        return out;
    }
    private void addPrimitives(JsonObject out){
        if(!out.has("values")){out.add("values",new JsonObject());out.addProperty("valid",false);out.addProperty("owner","andy");out.addProperty("coverage",0);out.addProperty("observation_at_ms",0);}
        var values=out.getAsJsonObject("values");var observations=out.has("concept_observations")?out.getAsJsonObject("concept_observations"):new JsonObject();
        for(String id:primitives.ids()){values.addProperty(id,primitives.activation(id));observations.add(id,primitives.observation(id));}
        out.add("concept_observations",observations);out.add("catalog",primitives.descriptors());out.add("primitive_attention",primitives.status());
    }
    boolean reached() {return snapshot.has("valid")&&snapshot.get("valid").getAsBoolean()&&attention!=null && (goal!=null&&goal.id().equals("TREE")&&treeSettings!=null
        ?attention.dynamics().reached(goal.minimumCoverage(),treeSettings.arrivalThreshold()):attention.reached());}
    boolean reached(long now) {
        return fresh(now) && (learnedArrivalActive ? learnedArrival.reached(now, learnedArrivalThreshold()) : reached());
    }
    JsonObject view() {return lastView.deepCopy();}
    ViewPose pose() {return lastPose;}
    long revision() {return revision;}
    boolean fresh(long now) {return snapshot.has("valid")&&snapshot.get("valid").getAsBoolean()&&now-lastMs>=-1000&&now-lastMs<=1500;}
    ConceptAttention.State attention() {return attention;}
    GoalCellAttention.Aim aim() {
        if (!hasTreeSearchTarget() || lastPose == null) return aim;
        var point = Vec3d.ofCenter(treeSearchTarget);
        var delta = point.subtract(lastPose.eye());
        double yaw = Math.toDegrees(Math.atan2(-delta.x, delta.z));
        double pitch = -Math.toDegrees(Math.atan2(delta.y, Math.hypot(delta.x, delta.z)));
        var region = new ConceptField.Region(List.of(treeSearchTarget), new Box(treeSearchTarget), point, 0, 0);
        var alignment = AlignmentPolicy.evaluate(0, 1, yaw - lastPose.yaw(), pitch - lastPose.pitch(), true,
            !interruptionOwner.isEmpty());
        return new GoalCellAttention.Aim(treeSearchTarget, point, yaw, pitch, 1, region, alignment, 0, interruptionOwner);
    }
    double goalOff() {
        if (hasTreeSearchTarget() && lastPose != null) {
            var delta = Vec3d.ofCenter(treeSearchTarget).subtract(lastPose.eye());
            double yaw = Math.toDegrees(Math.atan2(-delta.x, delta.z));
            return Math.abs(AlignmentPolicy.wrap(yaw - lastPose.yaw())) / 180;
        }
        return snapshot.has("values")?snapshot.getAsJsonObject("values").get("OFF").getAsDouble():1;
    }
}
