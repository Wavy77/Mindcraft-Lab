package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import com.wavy.andynative.perception.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class ConceptGoalTest {
    static class Pools extends ConceptGrowSearchTest.World {
        boolean present=true,covered=true;
        public JsonObject features(BlockPos p) {
            var f=super.features(p);boolean near=present&&Math.abs(p.getX())>=3&&Math.abs(p.getX())<=24&&Math.abs(p.getZ())<=24;
            f.addProperty("lava_pool_known",covered?1:0);f.addProperty("lava_pool_coverage",covered?1:0);
            f.addProperty("lava_pool_area",near?1:0);f.addProperty("lava_pool_breadth",near?1:0);return f;
        }
    }
    @Test void treeAliasAndQuotedConceptUseTheSameSearchAndSeededSelection() {
        var a=ConceptGrowSearch.walkToTree(new WalkToTreeTest.Trees(),ConceptGrowSearchTest.START,42);
        var b=ConceptGrowSearch.walkToConcept(new WalkToTreeTest.Trees(),ConceptGrowSearchTest.START,42,"tree");
        assertEquals(ConceptGrowSearchTest.finish(a),ConceptGrowSearchTest.finish(b));assertEquals(a.goal(),b.goal());
    }
    @Test void lavaDestinationEmergesFromQualifyingReachableDiffusersWithoutEditingTheWorld() {
        var world=new Pools();var search=ConceptGrowSearch.walkToConcept(world,ConceptGrowSearchTest.START,42,"lava pool");
        assertNull(search.goal());var frame=ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state(),frame.toString());assertEquals("LAVA_POOL",frame.get("goal_concept").getAsString());
        assertTrue(SpatialConcept.named("LAVA_POOL").qualifies(world.features(search.goal())));
        assertEquals(1,frame.get("concept_candidate_count").getAsInt());assertEquals(1,frame.get("selected_concept_activation").getAsDouble());
        assertTrue(search.executionRoute().stream().allMatch(e->e.travel()&&e.breaks().isEmpty()&&e.requiredSupports().isEmpty()));
        assertTrue(world.blocks.isEmpty());
        world.present=false;search.prepareForExecution();ConceptGrowSearchTest.finish(search);assertEquals("preview",search.state());assertDoesNotThrow(search::executionRoute);
    }
    @Test void absentOrUnknownPoolEvidenceNeverInventsAnEndpoint() {
        for(boolean unknown:new boolean[]{true,false}) {
            var world=new Pools();if(unknown)world.covered=false;else world.present=false;
            var search=ConceptGrowSearch.walkToConcept(world,ConceptGrowSearchTest.START,3,"LAVA_POOL");
            assertFalse(ConceptGrowSearchTest.finish(search).get("found").getAsBoolean());assertNull(search.goal());
        }
        assertThrows(IllegalArgumentException.class,()->SpatialConcept.named("FEAR"));
    }
    @Test void namedPoolUsesTheSameBranchViewDiffusionAndReplayPipeline(@TempDir Path logs) throws Exception {
        var source=new Pools(){
            public ViewSensor vision(){return new ViewSensor(){
                public ViewPose initialPose(BlockPos p){return new ViewPose(new Vec3d(p.getX()+.5,p.getY()+1.62,p.getZ()+.5),0,0,90,1.5,1.62);}
                public JsonObject observe(ViewPose pose,Set<BlockPos> removed,Set<BlockPos> placed){
                    var feet=BlockPos.ofFloored(pose.eye().x,pose.eye().y-pose.eyeHeight(),pose.eye().z);
                    var sample=view(pose,false);sample.add("features",features(feet));
                    if(features(feet).get("lava_pool_area").getAsDouble()>0) {
                        var lava=ConceptApproachGoalTest.hit("minecraft:lava",feet.getX()+2,feet.getY()-1,feet.getZ(),2.5);
                        lava.addProperty("fluid","minecraft:lava");lava.addProperty("source_fluid",true);sample.getAsJsonArray("blocks").add(lava);
                    }
                    return sample;
                }
            };}
        };
        var search=ConceptGrowSearch.walkToConcept(source,ConceptGrowSearchTest.START,42,"LAVA_POOL");
        var journal=search.recordTo(logs,"getto_concept","pool-view");var frame=ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state(),frame.toString());assertNotNull(search.destinationView());
        assertTrue(frame.get("selected_concept_activation").getAsDouble()>=SpatialConcept.named("LAVA_POOL").threshold());
        search.closeReplay();assertTrue(journal.awaitWrites());
        var lines=java.nio.file.Files.readString(journal.path());
        assertTrue(lines.contains("concept_destination_selected"));assertTrue(lines.contains("diffuser_perception_sample"));assertTrue(lines.contains("LAVA_POOL"));
    }
    @Test void ruleChangesApplyThroughTheGenericEvaluatorWithoutChangingTheSearch() {
        var d=JsonParser.parseString("""
          {"id":"FUTURE","provider":"view_features","observation_cost":1,"coverage_feature":"known","temporal_mode":"smooth",
           "terms":[{"name":"signal","weight":"weight","features":["signal"]}]}
          """).getAsJsonObject();
        var rule=JsonParser.parseString("{\"walk_threshold\":0.6,\"minimum_coverage\":0.5,\"weight\":0.8}").getAsJsonObject();
        var f=JsonParser.parseString("{\"known\":1,\"signal\":1}").getAsJsonObject();
        assertTrue(new SpatialConcept(d,rule).qualifies(f));rule.addProperty("weight",.2);assertFalse(new SpatialConcept(d,rule).qualifies(f));
    }
    private JsonObject view(ViewPose pose,boolean lava) {
        var sample=new JsonObject();sample.addProperty("sample_id",1);sample.addProperty("observed_at_ms",1000);
        sample.addProperty("coverage",1);sample.add("eye",EyeRayPerception.vector(pose.eye()));
        var features=new JsonObject();features.addProperty("lava_pool_known",1);features.addProperty("lava_pool_area",lava?1:0);
        features.addProperty("lava_pool_breadth",lava?1:0);sample.add("features",features);sample.add("blocks",new JsonArray());return sample;
    }
    @Test void poolActivationUsesIndependentBranchHistoryAndItsSharedThreshold() {
        var pose=new ViewPose(new Vec3d(.5,65.62,.5),0,0,90,1.5,1.62);
        var root=DiffuserPerception.observe(null,pose,view(pose,false),0);
        var reached=root.advance(pose,view(pose,true),500);var sibling=root.advance(pose,view(pose,false),500);
        var concept=SpatialConcept.named("LAVA_POOL");assertTrue(reached.qualifies(concept));assertFalse(sibling.qualifies(concept));
        assertEquals(0,root.activation(concept));assertEquals(0,sibling.activation(concept));
        var missing=view(pose,true);missing.addProperty("coverage",0);assertFalse(reached.advance(pose,missing,500).qualifies(concept));
    }
    @Test void visibleSeedUsesExistingConnectedSourceMeasurementAndNoSeedMeansNoHiddenPoolSearch() {
        var pose=new ViewPose(new Vec3d(.5,65.62,.5),0,0,90,1.5,1.62);var calls=new int[1];
        LavaPatchMeasurement.Field field=new LavaPatchMeasurement.Field(){
            public boolean known(BlockPos p){calls[0]++;return true;}
            public boolean sourceLava(BlockPos p){return p.getY()==63&&p.getX()>=3&&p.getX()<7&&p.getZ()>=0&&p.getZ()<4;}
        };
        var sample=view(pose,false);SpatialConceptViews.enrich(sample,field);assertEquals(0,calls[0]);
        var hit=JsonParser.parseString("{\"x\":3,\"y\":63,\"z\":0,\"fluid\":\"minecraft:lava\",\"source_fluid\":true,\"distance\":4}").getAsJsonObject();
        sample.getAsJsonArray("blocks").add(hit);SpatialConceptViews.enrich(sample,field);
        assertTrue(calls[0]>0);assertEquals(1,SpatialConcept.named("LAVA_POOL").activation(sample.getAsJsonObject("features")));
        var later=sample.deepCopy();later.addProperty("observed_at_ms",2000);SpatialConceptViews.enrich(later,field);
        assertEquals(EyeRayPerception.fingerprint(sample),EyeRayPerception.fingerprint(later));
    }
    @Test void genericNavigationKeepsCorrelationAndFailsClosedWithoutABody(@TempDir Path logs) {
        var statuses=new ArrayList<JsonObject>();var original=new ConceptApproachTrialTest.Original();
        var nav=new ConceptGrowNavigation(original,new com.wavy.andynative.control.MotorIntentBus(),logs,ignored->{},statuses::add);
        nav.walkToConcept(null,42,"pool-request","LAVA_POOL");
        assertEquals("failed",nav.status().get("state").getAsString());assertEquals("pool-request",nav.status().get("request_id").getAsString());
        assertEquals("LAVA_POOL",nav.status().get("goal_concept").getAsString());assertEquals(0,original.moves);
        assertThrows(IllegalArgumentException.class,()->nav.walkToConcept(null,42,"invalid","FEAR"));
        assertEquals("pool-request",nav.status().get("request_id").getAsString());
    }
}
