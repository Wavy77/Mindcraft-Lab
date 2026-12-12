package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.perception.*;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class DiffuserVisionTest {
    @Test void firstAcceptedSourceCompletesWithoutAnotherViewOrProposal(@org.junit.jupiter.api.io.TempDir java.nio.file.Path logs) throws Exception {
        var source=new World();var near=new EyeRayPerceptionTest.Field();
        near.blocks.put(new BlockPos(0,64,2),"minecraft:oak_log");near.blocks.put(new BlockPos(0,65,2),"minecraft:oak_leaves");source.field=near;
        var search=ConceptGrowSearch.walkToTree(source,ConceptGrowSearchTest.START,42);
        var journal=search.recordTo(logs,"first-accepted-source","first-source");
        int reads=source.reads;near.blocks.clear();
        var result=ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state());assertEquals(0,result.get("attempts").getAsInt());
        assertEquals(1,result.get("concept_candidate_count").getAsInt());assertEquals(reads,source.reads);
        search.prepareForExecution();assertDoesNotThrow(()->ConceptApproachTrial.walkingRequest(search));
        assertEquals("preview",search.state());assertEquals(reads,source.reads);
        search.closeReplay();assertTrue(journal.awaitWrites());
        var report=com.wavy.andynative.record.FrozenDiffuserArchive.inspect(logs,ConceptGrowSearchTest.START,"inspect")
            .get(20,java.util.concurrent.TimeUnit.SECONDS);
        assertEquals("written",report.get("state").getAsString(),report.toString());
    }
    static class World extends ConceptGrowSearchTest.World implements ViewSensor {
        EyeRayPerception.Field field=new EyeRayPerceptionTest.Field();int reads;
        public ViewSensor vision() { return this; }
        public ViewPose initialPose(BlockPos feet) { return EyeRayPerceptionTest.POSE.at(feet,0,0); }
        public JsonObject observe(ViewPose pose,Set<BlockPos> removed,Set<BlockPos> placed) {
            reads++;return EyeRayPerception.sample(field,pose,true);
        }
    }
    static JsonObject view(double log,double leaves) {
        var result=EyeRayPerception.sample(new EyeRayPerceptionTest.Field(),EyeRayPerceptionTest.POSE,true);
        result.addProperty("sample_id",1);var f=result.getAsJsonObject("features");
        f.addProperty("log",log);f.addProperty("leaves",leaves);return result;
    }
    @Test void siblingObserversDoNotShareOrMutateTheirConceptHistory() {
        var pose=EyeRayPerceptionTest.POSE;
        var parent=DiffuserPerception.observe(null,pose,view(0,0),0);
        var a=parent.advance(pose,view(.65,0),500);var b=parent.advance(pose,view(0,.65),500);
        assertEquals(0,parent.values().tree());assertEquals(0,a.values().leaves());assertEquals(0,b.values().log());
        assertTrue(a.values().tree()<TreeConcept.THRESHOLD);assertTrue(b.values().tree()<TreeConcept.THRESHOLD);
        var c=a.advance(pose,view(0,0),500);
        assertTrue(c.values().log()<a.values().log());assertEquals(.65,a.values().log());
    }
    @Test void rawObservationCacheIncludesOrientationAndPredictedWorldEdits() {
        var source=new World();var world=new GrowWorld(source);var pose=source.initialPose(ConceptGrowSearchTest.START);
        var first=world.observe(pose,Set.of(),Set.of());
        assertEquals(first,world.observe(pose,Set.of(),Set.of()));assertEquals(1,source.reads);
        world.observe(new ViewPose(pose.eye(),180,0,pose.fov(),pose.aspect(),pose.eyeHeight()),Set.of(),Set.of());
        world.observe(pose,Set.of(BlockPos.ORIGIN),Set.of());world.observe(pose,Set.of(),Set.of(BlockPos.ORIGIN));
        assertEquals(4,source.reads);assertEquals(4,world.viewCount());
    }
    @Test void routeConceptsUseTheDiffuserViewRatherThanThePrivilegedTerrainSummary() {
        var source=new World();source.field=new EyeRayPerception.Field() {
            public boolean known(BlockPos p) { return true; }
            public JsonObject hit(Vec3d eye,Vec3d end) {
                var point=eye.add(end.subtract(eye).normalize().multiply(3));
                var block=EyeRayPerception.coordinate(BlockPos.ofFloored(point));
                block.addProperty("block","minecraft:stone");block.addProperty("fluid","empty");
                block.addProperty("distance",3);block.addProperty("blocking",true);block.addProperty("geological",true);return block;
            }
        };
        var start=ConceptGrowSearchTest.START;var search=new ConceptGrowSearch(source,start,start.east(6),42);
        var frame=ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state(),frame.toString());assertEquals("branch_7x7_view_stream",frame.get("concept_source").getAsString());
        assertTrue(source.features(start).get("sky").getAsDouble()>0,"fixture terrain summary says surface");
        assertTrue(frame.getAsJsonArray("steps").asList().stream().anyMatch(e -> e.getAsJsonObject().getAsJsonObject("concepts")
            .getAsJsonObject("CAVE").get("activation").getAsDouble()>.5));
        assertTrue(frame.getAsJsonArray("steps").asList().stream().allMatch(e -> e.getAsJsonObject().getAsJsonObject("concepts")
            .getAsJsonObject("SURFACE").get("activation").getAsDouble()<.05));
        assertTrue(frame.get("perception_samples").getAsInt()>frame.getAsJsonArray("nodes").size(),
            "perception observations are not all motor waypoints");
    }
    @Test void sparseMacroEdgesStillObserveIntermediatePosesWithoutRestrictingHeading() {
        var source=new World();var world=new GrowWorld(source);var start=ConceptGrowSearchTest.START;var goal=start.add(6,0,2);
        var a=com.wavy.andynative.conceptpath.ConceptProbe.at(world,start);
        var b=com.wavy.andynative.conceptpath.ConceptProbe.at(world,goal);
        var edge=new GrowEdge(GrowEdge.Skill.RUN,start,goal,Set.of(),Set.of(),List.of(a,b),0,0,0);
        edge=DiffuserPerception.dense(edge,world);
        var initial=world.initialPerception(start);DiffuserPerception.Trace trace=null;
        for(int slice=0;slice<10 && trace==null;slice++) {
            world.slice(Long.MAX_VALUE,Set.of());
            try { trace=DiffuserPerception.trace(world,initial,edge,Set.of(),Set.of()); }
            catch(GrowWorld.SliceEnd pending) { /* Shared sensor cache resumes in the next slice. */ }
        }
        assertNotNull(trace);
        assertEquals(7,trace.states().size());
        double yaw=Math.toDegrees(Math.atan2(-6,2));
        assertTrue(trace.states().values().stream().allMatch(s -> Math.abs(s.pose().yaw()-yaw)<.001));
    }
    @Test void changingAViewInvalidatesAFinalizedRoute() {
        var source=new World();var field=EyeRayPerceptionTest.tree();source.field=field;
        var start=ConceptGrowSearchTest.START;var search=new ConceptGrowSearch(source,start,start.east(2),42);
        ConceptGrowSearchTest.finish(search);assertEquals("preview",search.state());
        field.blocks.clear();search.prepareForExecution();
        assertEquals("terrain_changed",ConceptGrowSearchTest.finish(search).get("state").getAsString());
    }
    @Test void treeDiscoveryRetainsTheQualifyingViewAndRecordsPerceptionProvenance(@org.junit.jupiter.api.io.TempDir java.nio.file.Path logs) throws Exception {
        var source=new World();source.field=EyeRayPerceptionTest.tree();
        var search=ConceptGrowSearch.walkToTree(source,ConceptGrowSearchTest.START,42);
        var journal=search.recordTo(logs,"vision_tree_test","vision-tree");
        var frame=ConceptGrowSearchTest.finish(search);search.closeReplay();assertTrue(journal.awaitWrites());
        assertEquals("preview",search.state(),frame.toString());assertNotNull(search.destinationView());
        assertEquals("TREE",search.destinationConcept().id());
        var raw=source.observe(search.destinationView(),Set.of(),Set.of());
        assertTrue(search.destinationConcept().qualifies(raw.getAsJsonObject("features")),raw.toString());
        var rows=java.nio.file.Files.readAllLines(journal.path()).stream().map(s -> com.google.gson.JsonParser.parseString(s).getAsJsonObject()).toList();
        assertTrue(rows.stream().anyMatch(r -> r.get("event").getAsString().equals("diffuser_perception_sample")));
        assertTrue(rows.stream().filter(r -> r.get("event").getAsString().equals("concept_destination_selected"))
            .allMatch(r -> r.getAsJsonObject("data").has("selected_view")));
        var chosen=rows.stream().filter(r -> r.get("event").getAsString().equals("concept_destination_selected"))
            .findFirst().orElseThrow().getAsJsonObject("data");
        var artifact=chosen.getAsJsonObject("selected_view_artifact");
        assertTrue(java.nio.file.Files.isRegularFile(java.nio.file.Path.of(artifact.get("png").getAsString())));
        var saved=com.google.gson.JsonParser.parseString(java.nio.file.Files.readString(
            java.nio.file.Path.of(artifact.get("snapshot").getAsString()))).getAsJsonObject();
        assertEquals(chosen.get("view"),saved.getAsJsonObject("selection").get("view"));
        assertEquals(chosen.get("activation"),saved.getAsJsonObject("selection").get("activation"));
        assertTrue(search.snapshot("done","minecraft:overworld").has("selected_view_artifact"));
        int readsBeforeInspection=source.reads;
        var report=com.wavy.andynative.record.FrozenDiffuserArchive.inspect(logs,search.goal(),"inspect-chosen")
            .get(20,java.util.concurrent.TimeUnit.SECONDS);
        assertEquals("written",report.get("state").getAsString(),report.toString());
        assertEquals(readsBeforeInspection,source.reads,"inspection must never invoke a sensor");
        var archive=com.google.gson.JsonParser.parseString(java.nio.file.Files.readString(
            java.nio.file.Path.of(report.get("archive").getAsString()))).getAsJsonObject();
        assertTrue(archive.getAsJsonArray("observations").size()>1);
        assertEquals(1,archive.getAsJsonArray("observations").asList().stream()
            .filter(row->row.getAsJsonObject().get("selected").getAsBoolean()).count(),"branch identity must not label sibling views as the winner");
        assertTrue(archive.getAsJsonArray("observations").asList().stream().anyMatch(row -> row.getAsJsonObject().has("route_concepts")));
        var exploration=frame.getAsJsonObject("frozen_exploration_graph");
        assertEquals("diffuser_exploration",exploration.get("channel").getAsString());
        assertEquals(archive.get("exploration_graph"),exploration);
        assertEquals(archive.getAsJsonArray("observations").asList().stream().map(e->{var r=e.getAsJsonObject();return r.get("x")+","+r.get("y")+","+r.get("z");}).distinct().count(),exploration.getAsJsonArray("nodes").size());
        var frozenBefore=archive.deepCopy();search.prepareForExecution();ConceptGrowSearchTest.finish(search);
        assertEquals(exploration,search.snapshot("executing","minecraft:overworld").get("frozen_exploration_graph"));
        var frames=new java.util.ArrayList<JsonObject>();var executionView=new ConceptApproachView(frames::add);
        executionView.execution(search.snapshot("executing","minecraft:overworld"),"running","motor handoff");
        assertEquals(exploration,frames.getLast().get("frozen_exploration_graph"));
        assertEquals("concept_approach",frames.getLast().getAsJsonObject("graph").get("channel").getAsString());
        assertEquals(frozenBefore,com.google.gson.JsonParser.parseString(java.nio.file.Files.readString(
            java.nio.file.Path.of(report.get("archive").getAsString()))).getAsJsonObject(),"later execution validation cannot rewrite frozen discovery evidence");
    }
    @Test void numericFeetRoutesAlsoFreezeSampledExplorationWithoutChangingTheirMotorWaypoints(@org.junit.jupiter.api.io.TempDir java.nio.file.Path logs) throws Exception {
        var source=new World();var start=ConceptGrowSearchTest.START;var goal=start.add(6,0,2);
        var search=new ConceptGrowSearch(source,start,goal,42);var journal=search.recordTo(logs,"getto","coordinate-views");
        var frame=ConceptGrowSearchTest.finish(search);assertEquals("preview",search.state(),frame.toString());
        var route=search.executionRoute();assertEquals(goal,search.goal());
        var graph=frame.getAsJsonObject("frozen_exploration_graph");assertNotNull(graph);
        var blue=graph.getAsJsonArray("nodes").asList().stream().map(e->e.getAsJsonObject())
            .filter(n->n.get("color").getAsInt()==0xB07C94B5).findFirst().orElseThrow();
        int reads=source.reads;search.closeReplay();assertTrue(journal.awaitWrites());
        var report=com.wavy.andynative.record.FrozenDiffuserArchive.inspect(logs,new BlockPos(blue.get("x").getAsInt(),blue.get("y").getAsInt(),blue.get("z").getAsInt()),"numeric-blue")
            .get(20,java.util.concurrent.TimeUnit.SECONDS);
        assertEquals("written",report.get("state").getAsString(),report.toString());assertEquals("COORDINATE",report.get("goal_concept").getAsString());
        assertEquals(reads,source.reads);assertEquals(route,search.executionRoute());
        assertEquals(graph,report.get("frozen_exploration_graph"));
    }
    @Test void temporalVisualConceptsMatchTheLiveObserverFixture() throws Exception {
        var frames=new com.google.gson.JsonArray();DiffuserPerception.State state=null;long clock=0;
        for(var values:List.of(new double[]{.65,.65},new double[]{0,.65},new double[]{0,0},new double[]{.65,0})) {
            var raw=view(values[0],values[1]);state=DiffuserPerception.observe(state,EyeRayPerceptionTest.POSE,raw,500);
            var row=new JsonObject();row.addProperty("now",clock);row.add("features",raw.get("features").deepCopy());
            var actual=new JsonObject();actual.addProperty("LOG",state.values().log());actual.addProperty("LEAVES",state.values().leaves());
            actual.addProperty("WATER",state.values().water());actual.addProperty("TREE",state.values().tree());
            actual.addProperty("SURFACE",state.values().surface());actual.addProperty("CAVE",state.values().cave());
            row.add("expected",actual);frames.add(row);clock+=500;
        }
        java.nio.file.Files.writeString(java.nio.file.Path.of("build","diffuser-observer-parity.json"),frames.toString());
    }
}
