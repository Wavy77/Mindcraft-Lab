package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.*;
import com.wavy.andynative.perception.*;
import com.wavy.andynative.conceptpath.ConceptProbe;
import java.util.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class EmbodiedConceptTest {
    static final BlockPos START=ConceptGrowSearchTest.START;
    static JsonObject view(double log,double leaves) {
        var view=DiffuserVisionTest.view(log,leaves);view.addProperty("hypothetical",false);
        if(log>0)view.getAsJsonArray("blocks").add(PrimitiveConceptAttentionTest.hit(0,"minecraft:oak_log",2));
        if(leaves>0)view.getAsJsonArray("blocks").add(PrimitiveConceptAttentionTest.hit(1,"minecraft:oak_leaves",3));
        return view;
    }
    static GrowEdge edge(GrowEdge.Skill skill,BlockPos from,BlockPos to) {
        return new GrowEdge(skill,from,to,Set.of(),Set.of(),List.of(new ConceptProbe.Sample(to,.8,0,1)),0,
            Math.max(0,to.getY()-from.getY()),Math.max(0,from.getY()-to.getY()));
    }
    static double value(EmbodiedConceptObserver observer,String name) {return observer.snapshot().getAsJsonObject("values").get(name).getAsDouble();}

    @Test void allDiffuserConceptsAlsoBelongToAndyAndBranchHistoryIsIsolated() {
        var observer=new EmbodiedConceptObserver();var pose=EyeRayPerceptionTest.POSE;
        var sample=view(.65,.65);
        var branch=DiffuserPerception.observe(null,pose,sample,0).attend(SpatialConcept.named("TREE"));
        var saved=branch.summary().deepCopy();
        observer.goal("TREE");observer.observeEdge(edge(GrowEdge.Skill.ASCENDING,START,START.east().up()),pose,sample,1000);
        var values=observer.snapshot().getAsJsonObject("values");
        var expected=new HashSet<>(ConceptModel.defaults().withVisualNames().withAttention().names());
        expected.addAll(List.of("EDGE","ELEVATION","DIGSITE","GOAL"));assertTrue(values.keySet().containsAll(expected));
        assertTrue(values.keySet().stream().filter(id->!expected.contains(id)).allMatch(id->id.startsWith("BLOCK_")));
        assertTrue(value(observer,"GOINGUP")>0);assertTrue(value(observer,"UPHILL")>0);
        assertEquals(0,value(observer,"TREE"));
        assertTrue(value(observer,"OFF")<1);assertFalse(observer.snapshot().get("hypothetical").getAsBoolean());
        assertEquals(saved,branch.summary());
        var copy=observer.snapshot();copy.getAsJsonObject("values").addProperty("TREE",1);
        assertEquals(0,value(observer,"TREE"));
    }
    @Test void observedTreeConsumesFreshGraphletActivationInItsOwnContext() {
        var observer = new EmbodiedConceptObserver();
        observer.observeEdge(edge(GrowEdge.Skill.RUN, START, START), EyeRayPerceptionTest.POSE, view(.65,.65), 1000);
        var publication = new JsonObject(); publication.addProperty("context_id", 4);
        var values = new JsonObject(); values.addProperty("TREE", 1); publication.add("values", values);
        var evidence = new JsonObject(); evidence.addProperty("source", "graphlet");
        evidence.addProperty("valid", true); evidence.addProperty("observation_at_ms", 1000);
        var observations = new JsonObject(); observations.add("TREE", evidence); publication.add("concept_observations", observations);
        observer.acceptGraphletActivation(publication, 3);
        assertEquals(0, observer.snapshot(1000).getAsJsonObject("values").get("TREE").getAsDouble());
        observer.acceptGraphletActivation(publication, 4);
        assertEquals(1, observer.snapshot(1000).getAsJsonObject("values").get("TREE").getAsDouble());
        assertEquals(0, observer.snapshot(2501).getAsJsonObject("values").get("TREE").getAsDouble());
        evidence.addProperty("valid", false);
        observer.acceptGraphletActivation(publication, 4);
        assertEquals(0, observer.snapshot(1000).getAsJsonObject("values").get("TREE").getAsDouble());
    }
    @Test void goalRelatedLeavesReduceOffImmediatelyButCannotCompleteFromMemory() {
        var observer=new EmbodiedConceptObserver();var pose=EyeRayPerceptionTest.POSE;
        var stationary=edge(GrowEdge.Skill.RUN,START,START);
        observer.goal("TREE");observer.observeEdge(stationary,pose,view(0,0),1000);
        assertEquals(1,value(observer,"OFF"));assertFalse(observer.reached());
        var leaves=view(0,.65);
        leaves.getAsJsonArray("blocks").add(ConceptApproachGoalTest.hit("minecraft:oak_leaves",0,64,2,2));
        observer.observeEdge(stationary,pose,leaves,1000);
        assertTrue(value(observer,"OFF")<.74);assertTrue(value(observer,"CLOSE")>0);assertFalse(observer.reached());
        for(int x=-1;x<=1;x++)leaves.getAsJsonArray("blocks").add(ConceptApproachGoalTest.hit("minecraft:oak_leaves",x,64,2,2));
        observer.observeEdge(stationary,pose,leaves,1000);
        assertTrue(observer.reached());assertTrue(value(observer,"CLOSE")>=SpatialConcept.named("TREE").threshold());
        observer.observeEdge(stationary,pose,view(0,0),1000);
        assertEquals(0,value(observer,"CLOSE"));assertFalse(observer.reached());
        observer.goal(null);observer.observeEdge(stationary,pose,leaves,1000);
        assertEquals(0,value(observer,"OFF"));assertEquals(0,value(observer,"CLOSE"));
    }
    @Test void matchedTreeRootSuppliesAnAimWithoutClaimingVisualArrival() {
        var observer = new EmbodiedConceptObserver();
        observer.goal("TREE");
        observer.observeEdge(edge(GrowEdge.Skill.RUN, START, START), EyeRayPerceptionTest.POSE, view(0,0), 1000);
        var root = START.south(12);
        observer.treeSearchTarget(root);
        assertEquals(root, observer.aim().cell());
        assertTrue(observer.goalOff() < .1);
        assertFalse(observer.reached());
        observer.treeSearchTarget(null);
        assertNull(observer.aim());
        assertEquals(1, observer.goalOff());
    }
    @Test void liveSubBlockClimbingActivatesGoingUpBeforeCrossingAVoxelBoundary() {
        var observer=new EmbodiedConceptObserver();
        var controls=new MotorSnapshot(true,false,false,false,true,false,false,false,false,-1,0,0);
        var pose=EyeRayPerceptionTest.POSE;
        observer.observe("world",START,pose,view(0,0),controls,1000);
        var lifted=new ViewPose(pose.eye().add(.1,.1,0),pose.yaw(),pose.pitch(),pose.fov(),pose.aspect(),pose.eyeHeight());
        observer.observe("world",START,lifted,view(0,0),controls,1050);
        assertTrue(value(observer,"GOINGUP")>0);assertTrue(value(observer,"UPHILL")>0);
        observer.observe("new-world",START,lifted,view(0,0),MotorSnapshot.NEUTRAL,1100);
        assertEquals(0,value(observer,"GOINGUP"));assertEquals(0,value(observer,"OFF"));
    }
    @Test void actualMiningBridgingAndMotorSwitchesUseSharedEvaluators() {
        var observer=new EmbodiedConceptObserver();var pose=EyeRayPerceptionTest.POSE;
        var side=edge(GrowEdge.Skill.DIG_SIDE,START,START.east());
        observer.observeEdge(side,pose,view(0,0),1000);assertEquals(1,value(observer,"DIGSIDE"));
        var turn=new GrowEdge(GrowEdge.Skill.DIG_SIDE,START.east(),START.east().south(),Set.of(START.east().south()),
            Set.of(),List.of(new ConceptProbe.Sample(START,.8,0,1)),0,0,0);
        // Include actual excavation evidence in both intervals for a compound digging episode.
        side=new GrowEdge(side.skill(),side.from(),side.to(),Set.of(START.east()),Set.of(),side.evidence(),0,0,0);
        observer.observeEdge(side,pose,view(0,0),1050);
        observer.observeEdge(turn,pose,view(0,0),1100);assertEquals(1,value(observer,"TUNNELING"));
        observer.observeEdge(edge(GrowEdge.Skill.BRIDGE,START,START.south()),pose,view(0,0),1150);
        assertEquals(1,value(observer,"BRIDGE"));assertEquals(1,value(observer,"SWITCHMOTOR"));
        observer.observeEdge(edge(GrowEdge.Skill.DIG_DOWN,START,START.down()),pose,view(0,0),1200);
        assertTrue(value(observer,"DIGDOWN")>0);
    }
    @Test void scanFollowsOnlyAnObservedConceptSupportedOffDecreaseOtherwiseWalksRandomly() {
        var a=new EmbodiedConceptNavigation.Direction(START.east(),-90,.2,.1,100,180,.4);
        var b=new EmbodiedConceptNavigation.Direction(START.north(),180,.4,.2,0,0,.2);
        var result=EmbodiedConceptNavigation.choose(1,null,List.of(b,a),new Random(42));
        assertEquals(com.wavy.andynative.conceptcore.ExplorationPolicy.Mode.FOLLOW,result.mode());assertEquals(1,result.direction().id());
        var emptySignal=new EmbodiedConceptNavigation.Direction(START.east(),0,.1,0,0,0,0);
        assertEquals(com.wavy.andynative.conceptcore.ExplorationPolicy.Mode.RANDOM,
            EmbodiedConceptNavigation.choose(1,null,List.of(emptySignal),new Random(42)).mode());
        assertEquals(com.wavy.andynative.conceptcore.ExplorationPolicy.Mode.BLOCKED,
            EmbodiedConceptNavigation.choose(1,null,List.of(),new Random(42)).mode());
        var instruction=new com.wavy.andynative.conceptcore.ExplorationPolicy.Instruction("GOINGUP",1);
        assertEquals(com.wavy.andynative.conceptcore.ExplorationPolicy.Mode.INSTRUCTION,
            EmbodiedConceptNavigation.choose(1,instruction,List.of(),new Random(42)).mode());
    }
    @Test void aScanRequiresANewAlignedObservationAtTheActualEye() {
        var pose=EyeRayPerceptionTest.POSE;
        assertTrue(EmbodiedConceptNavigation.alignedSample(pose,pose.eye(),pose.yaw(),2,1));
        assertFalse(EmbodiedConceptNavigation.alignedSample(pose,pose.eye(),pose.yaw(),1,1));
        assertFalse(EmbodiedConceptNavigation.alignedSample(pose,pose.eye(),pose.yaw()+45,2,1));
        assertFalse(EmbodiedConceptNavigation.alignedSample(pose,pose.eye().add(1,0,0),pose.yaw(),2,1));
    }
    @Test void missingBodyFailsNamedGettoWithItsOwnTaskAndRequestCorrelation() {
        var events=new ArrayList<JsonObject>();
        var navigation=new EmbodiedConceptNavigation(new MotorIntentBus(),new EmbodiedConceptObserver(),events::add);
        navigation.start(null,"TREE","named-request",1000,"conceptgrow_navigation");
        assertEquals("failed",navigation.status().get("state").getAsString());
        assertEquals("conceptgrow_navigation",events.getLast().get("task").getAsString());
        assertEquals("named-request",events.getLast().get("request_id").getAsString());
        assertEquals("BODY_WORLD_UNAVAILABLE",events.getLast().get("reason").getAsString());
    }
    @Test void localStepsRejectWallsCliffsFluidsAndDiagonalCornerCutting() {
        var world=new ConceptGrowSearchTest.World();
        assertEquals(START.east(),EmbodiedConceptNavigation.neighbor(world,START,1,0));
        world.blocks.put(START.east(),"protected");world.blocks.put(START.east().up(),"protected");
        assertNull(EmbodiedConceptNavigation.neighbor(world,START,1,0));
        assertNull(EmbodiedConceptNavigation.neighbor(world,START,1,1));
        world.blocks.clear();world.blocks.put(START.east().down(),"air");world.blocks.put(START.east().down(2),"air");
        assertNull(EmbodiedConceptNavigation.neighbor(world,START,1,0));
        var wet=new ConceptGrowSearchTest.World(){public boolean dry(BlockPos p){return false;}};
        assertNull(EmbodiedConceptNavigation.neighbor(wet,START,0,1));
    }
}
