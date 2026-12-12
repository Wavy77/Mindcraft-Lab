package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.*;
import com.wavy.andynative.perception.*;
import java.util.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;

final class ConceptFieldTest {
    static final SpatialConcept TREE=SpatialConcept.named("TREE");
    static JsonObject view(double distance,int count,int offset) {
        var view=DiffuserVisionTest.view(0,.65);var hits=view.getAsJsonArray("blocks");
        for(int i=0;i<count;i++)hits.add(ConceptApproachGoalTest.hit("minecraft:oak_leaves",offset+i%3,64+i/3,2,distance));
        return view;
    }
    @Test void multipleRelatedBlocksActivateTogetherButDistantEvidenceStaysWeak() {
        var one=ConceptField.strongest(TREE,view(2,1,0));
        var near=ConceptField.strongest(TREE,view(2,4,0));
        var far=ConceptField.strongest(TREE,view(20,4,0));
        assertTrue(near.activation()>one.activation());assertTrue(near.activation()>=TREE.threshold());
        assertTrue(far.activation()<.01);assertEquals(4,near.blocks().size());
    }
    @Test void repeatedHitsAndUnrelatedDistantRegionsDoNotManufactureCompletion() {
        var first=view(2,1,0);var original=ConceptField.strongest(TREE,first);
        for(int i=0;i<20;i++)first.getAsJsonArray("blocks").add(first.getAsJsonArray("blocks").get(0).deepCopy());
        assertEquals(original,ConceptField.strongest(TREE,first));
        first.getAsJsonArray("blocks").add(ConceptApproachGoalTest.hit("minecraft:oak_leaves",20,64,2,2));
        assertEquals(1,ConceptField.strongest(TREE,first).blocks().size());
        assertEquals(original.activation(),ConceptField.strongest(TREE,first).activation());
    }
    @Test void foliageOnlyUsesTheSameCompletionDefinitionForPlanningAndRealArrival() {
        var raw=view(2,4,0);var state=DiffuserPerception.observe(null,EyeRayPerceptionTest.POSE,raw,0).attend(TREE);
        assertFalse(state.qualifies(TREE),"legacy recognition flags are deliberately independent");
        assertTrue(state.attention().reached());assertNull(TREE.approach().observe(raw));
        var actual=ConceptApproachTrial.arrivalAttention(TREE,EyeRayPerceptionTest.POSE,raw);
        assertEquals(state.attention(),actual);assertTrue(actual.reached());
        for(int i=0;i<10;i++)state=state.advance(EyeRayPerceptionTest.POSE,raw,500);
        assertEquals(actual.close(),state.attention().close(),1e-12,"reobserving the same evidence cannot inflate activation");
        var gone=state.advance(EyeRayPerceptionTest.POSE,DiffuserVisionTest.view(0,0),500);
        assertFalse(gone.attention().reached());assertEquals(1,gone.attention().off());
    }
    @Test void progressPastAnOldLeafMarkerIsJudgedByTheWholeField() {
        var start=view(5,2,0);var before=ConceptAttention.observe(null,TREE,EyeRayPerceptionTest.POSE,start,0);
        var closer=view(2,4,0);var pose=EyeRayPerceptionTest.POSE.at(new BlockPos(0,63,4),0,0);
        closer.add("eye",EyeRayPerception.vector(pose.eye()));
        var after=ConceptAttention.observe(before,TREE,pose,closer,930);
        assertTrue(after.close()>before.close());assertTrue(after.off()<before.off());
    }
    @Test void recordedViewsRefineCanopyAttentionIntoCurrentLocalEvidence() throws Exception {
        JsonObject fixture;
        try(var input=getClass().getResourceAsStream("/conceptgrow/tree-field-recorded-views.json")) {
            fixture=JsonParser.parseReader(new java.io.InputStreamReader(Objects.requireNonNull(input),java.nio.charset.StandardCharsets.UTF_8)).getAsJsonObject();
        }
        var result=new JsonObject();ConceptAttention.State before=null;
        for(String name:List.of("far","canopy_stall","near")) {
            var raw=fixture.getAsJsonObject(name);var eye=raw.getAsJsonObject("eye");
            var pose=new ViewPose(new Vec3d(eye.get("x").getAsDouble(),eye.get("y").getAsDouble(),eye.get("z").getAsDouble()),
                raw.get("yaw").getAsFloat(),raw.get("pitch").getAsFloat(),raw.get("vertical_fov").getAsDouble(),raw.get("aspect").getAsDouble(),1.62);
            var state=ConceptAttention.observe(before,TREE,pose,raw,1000);result.add(name,state.json());
            if(name.equals("far"))assertFalse(state.reached());
            if(name.equals("canopy_stall")){assertTrue(state.region().center().y<114);assertTrue(state.off()<1);}
            if(name.equals("near"))assertTrue(state.reached());
            before=state;
        }
        java.nio.file.Files.writeString(java.nio.file.Path.of("build","concept-field-recorded-replay.json"),result.toString());
    }
    @Test void namedTreeSearchCanFinishFromRelatedFoliageWithoutAnIndependentTrunkGate() {
        var source=new DiffuserVisionTest.World();var field=new EyeRayPerceptionTest.Field();source.field=field;
        for(int x=-1;x<=1;x++)for(int y=64;y<=65;y++)field.blocks.put(new BlockPos(x,y,2),"minecraft:oak_leaves");
        var search=ConceptGrowSearch.walkToTree(source,ConceptGrowSearchTest.START,42);
        var result=ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state());assertEquals(ConceptGrowSearchTest.START,search.goal());
        assertTrue(result.get("selected_close_activation").getAsDouble()>=TREE.threshold());
        assertTrue(result.get("selected_concept_activation").getAsDouble()<TREE.threshold());
        assertTrue(search.executionRoute().isEmpty());
    }
    @Test void fieldWeightingBenchmarkUsesOnlyTheExistingSnapshot() throws Exception {
        var field=new EyeRayPerceptionTest.Field();
        for(int x=-4;x<=4;x++)for(int y=63;y<=68;y++)field.blocks.put(new BlockPos(x,y,3),"minecraft:oak_leaves");
        var raw=EyeRayPerception.sample(field,EyeRayPerceptionTest.POSE,true);
        for(int i=0;i<2000;i++)ConceptField.strongest(TREE,raw);
        long[] times=new long[2000];double checksum=0;
        for(int i=0;i<times.length;i++){long t=System.nanoTime();checksum+=ConceptField.strongest(TREE,raw).activation();times[i]=System.nanoTime()-t;}
        Arrays.sort(times);var result=new JsonObject();result.addProperty("iterations",times.length);
        result.addProperty("unique_hits",raw.getAsJsonArray("blocks").size());result.addProperty("rays",49);
        result.addProperty("median_us",times[times.length/2]/1000.0);result.addProperty("p95_us",times[(int)(times.length*.95)]/1000.0);
        result.addProperty("checksum",checksum);java.nio.file.Files.writeString(java.nio.file.Path.of("build","concept-field-benchmark.json"),result.toString());
        assertTrue(checksum>0);
    }
}
