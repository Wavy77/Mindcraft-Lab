package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptProbe;
import com.wavy.andynative.perception.*;
import java.util.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;

final class ConceptAttentionTest {
    private static final SpatialConcept TREE=SpatialConcept.named("TREE");
    private static final BlockPos START=ConceptGrowSearchTest.START;
    private static final BlockPos TRUNK=START.south(12).up();
    private static ViewPose pose(BlockPos feet) { return EyeRayPerceptionTest.POSE.at(feet,0,0); }
    private static JsonObject view(BlockPos feet,boolean seen) {
        var out=DiffuserVisionTest.view(seen?.65:0,seen?.65:0);
        out.add("eye",EyeRayPerception.vector(pose(feet).eye()));
        if(seen) out.getAsJsonArray("blocks").add(ConceptApproachGoalTest.hit("minecraft:oak_log",
            TRUNK.getX(),TRUNK.getY(),TRUNK.getZ(),pose(feet).eye().distanceTo(TRUNK.toCenterPos())));
        return out;
    }
    private static DiffuserPerception.State initial() {
        return DiffuserPerception.observe(null,pose(START),view(START,true),0).attend(TREE);
    }
    @Test void proximityAndPreferenceImproveEvenWhenRecognitionStaysConstant() {
        var root=initial();var near=START.south(4);
        var closer=root.advance(pose(near),view(near,true),930);
        assertEquals(root.activation(TREE),closer.activation(TREE));
        assertTrue(closer.attention().close()>root.attention().close());
        assertTrue(closer.attention().priorityPenalty()<root.attention().priorityPenalty());
        assertTrue(closer.attention().off()<root.attention().off());
        assertFalse(TREE.approach().observe(closer.view()).ready(),"attention cannot declare a distant tree reached");
        assertEquals("CLOSE(TREE)",closer.summary().getAsJsonObject("attention").get("close_label").getAsString());
    }
    @Test void awayBranchIsSuppressedWithoutChangingItsSiblingOrRawPerception() {
        var root=initial();var raw=root.view().deepCopy();
        var nearer=START.south(4);var farther=START.north(4);
        var a=root.advance(pose(nearer),view(nearer,true),930);
        var b=root.advance(pose(farther),view(farther,true),930);
        assertTrue(root.attention().off()>0);assertTrue(a.attention().off()<root.attention().off());
        assertTrue(b.attention().off()>a.attention().off());assertTrue(b.attention().priorityPenalty()>a.attention().priorityPenalty());
        assertEquals(raw,root.view());
        var world=new GrowWorld(new ConceptGrowSearchTest.World());
        var edge=new GrowEdge(GrowEdge.Skill.RUN,START,farther,Set.of(),Set.of(),
            List.of(ConceptProbe.at(world,START),ConceptProbe.at(world,farther)),0,0,0);
        var model=ConceptModel.defaults().withAttention().observing(new DiffuserPerception.Trace(Map.of(farther,b)));
        var score=RouteConcepts.evaluate(edge,null,null,null,world,Set.of(),model);
        assertEquals("OFF",score.dominant());assertTrue(score.dislike()>0);
        assertTrue(score.concepts().values().stream().allMatch(v->v.cost()>=0));
    }
    @Test void missingEvidenceKeepsOffHighAndNeverCompletesTheGoal() {
        var unseen=DiffuserPerception.observe(null,pose(START),view(START,false),0).attend(TREE);
        assertNull(unseen.attention().lead());assertEquals(1,unseen.attention().off());
        var remembered=initial();var occluded=view(START,false);occluded.addProperty("coverage",0);
        var next=remembered.advance(pose(START),occluded,500);
        assertEquals(remembered.attention().lead(),next.attention().lead());
        assertTrue(next.attention().confidence()<remembered.attention().confidence());assertEquals(1,next.attention().off());
        var stalled=next.advance(pose(START),occluded,3000);
        assertEquals(1,stalled.attention().off());assertFalse(stalled.attention().reached());
    }
    @Test void attentionParameterReusesTheSourceDescriptorForLavaAsWell() {
        var lava=SpatialConcept.named("LAVA_POOL");var feet=START;
        var raw=view(feet,false);var hit=ConceptApproachGoalTest.hit("minecraft:lava",0,62,8,8);
        hit.addProperty("fluid","minecraft:lava");hit.addProperty("source_fluid",true);
        raw.getAsJsonArray("blocks").add(hit);
        for(String key:List.of("lava_pool_known","lava_pool_area","lava_pool_breadth"))raw.getAsJsonObject("features").addProperty(key,1);
        var state=ConceptAttention.observe(null,lava,pose(feet),raw,0);
        assertEquals("LAVA_POOL",state.concept());assertNotNull(state.lead());assertTrue(state.close()>0);
        assertEquals("CLOSE(LAVA_POOL)",state.json().get("close_label").getAsString());
    }
    @Test void visibleLeavesCanGuideAttentionWithoutBecomingATrunkArrival() {
        var raw=view(START,false);raw.getAsJsonObject("features").addProperty("leaves",.65);
        raw.getAsJsonArray("blocks").add(ConceptApproachGoalTest.hit("minecraft:oak_leaves",0,65,8,8));
        var state=DiffuserPerception.observe(null,pose(START),raw,0).attend(TREE);
        assertNotNull(state.attention().lead());assertTrue(state.attention().close()>0);
        assertNull(TREE.approach().observe(raw));assertFalse(state.qualifies(TREE));
    }
    @Test void stochasticViewsAreSeededSparseAndTimedByTravelRatherThanBlockCount() {
        var source=new DiffuserVisionTest.World();var world=new GrowWorld(source);var goal=START.add(20,0,7);
        var raw=new GrowEdge(GrowEdge.Skill.RUN,START,goal,Set.of(),Set.of(),
            List.of(ConceptProbe.at(world,START),ConceptProbe.at(world,goal)),0,0,0);
        var spaced=DiffuserPerception.spaced(raw,world,42);
        assertEquals(spaced,DiffuserPerception.spaced(raw,world,42));
        assertNotEquals(spaced.evidence(),DiffuserPerception.spaced(raw,world,43).evidence());
        assertTrue(spaced.evidence().size()<DiffuserPerception.dense(raw,world).evidence().size());
        assertEquals(START,spaced.evidence().getFirst().position());assertEquals(goal,spaced.evidence().getLast().position());
        world.slice(Long.MAX_VALUE,Set.of());var initial=world.initialPerception(START).attend(TREE);
        DiffuserPerception.Trace trace=null;
        for(int slice=0;slice<10 && trace==null;slice++) {
            world.slice(Long.MAX_VALUE,Set.of());
            try {trace=DiffuserPerception.trace(world,initial,spaced,Set.of(),Set.of(),s->{},true,true);}
            catch(GrowWorld.SliceEnd pending) { /* Production resumes from its shared view cache too. */ }
        }
        assertNotNull(trace);
        assertEquals(spaced.evidence().size(),trace.states().size());
        double distance=0;for(int i=1;i<spaced.evidence().size();i++)
            distance+=Math.sqrt(spaced.evidence().get(i-1).position().getSquaredDistance(spaced.evidence().get(i).position()));
        assertEquals(250+distance/4.3*1000,trace.at(goal).virtualMs(),spaced.evidence().size());
        assertTrue(source.reads<DiffuserPerception.dense(raw,world).evidence().size());
    }
}
