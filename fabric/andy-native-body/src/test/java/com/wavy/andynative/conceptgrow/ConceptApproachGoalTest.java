package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.*;
import com.wavy.andynative.perception.*;
import java.util.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.*;

final class ConceptApproachGoalTest {
    static JsonObject hit(String name,int x,int y,int z,double distance) {
        var hit=EyeRayPerception.coordinate(new BlockPos(x,y,z));hit.addProperty("block",name);hit.addProperty("distance",distance);return hit;
    }
    static JsonObject view(JsonObject... hits) {
        var out=new JsonObject();out.add("eye",EyeRayPerception.vector(new Vec3d(.5,64.62,.5)));
        var blocks=new JsonArray();for(var hit:hits)blocks.add(hit);out.add("blocks",blocks);return out;
    }
    @Test void visibleTrunkDistanceIsIndependentOfHowManyLeavesFillTheView() {
        var goal=SpatialConcept.named("TREE").approach();
        var far=view(hit("minecraft:oak_log",0,64,12,11.5));
        for(int i=0;i<30;i++)far.getAsJsonArray("blocks").add(hit("minecraft:oak_leaves",i,65,3,4));
        assertFalse(goal.observe(far).ready());assertEquals(12,goal.observe(far).horizontalDistance());
        assertTrue(goal.observe(view(hit("minecraft:oak_log",0,64,2,1.5))).ready());
        assertNull(goal.observe(view(hit("minecraft:oak_leaves",0,64,1,.5))));
        assertFalse(goal.observe(view(hit("minecraft:oak_log",0,70,1,6))).ready(),"high canopy wood is not reachable just because it is horizontally close");
    }
    @Test void lavaArrivalRequiresVisibleSourceEvidenceRatherThanFlowingFluid() {
        var goal=SpatialConcept.named("LAVA_POOL").approach();var lava=hit("minecraft:lava",2,62,0,2.5);
        lava.addProperty("fluid","minecraft:lava");lava.addProperty("source_fluid",false);
        assertNull(goal.observe(view(lava)));lava.addProperty("source_fluid",true);
        assertTrue(goal.observe(view(lava)).ready());lava.addProperty("x",20);lava.addProperty("distance",20);
        assertFalse(goal.observe(view(lava)).ready());
    }
    @Test void farRecognizedTreeGuidesDiffusionToANearTrunkStanceAndLogsWhy(@TempDir Path logs) throws Exception {
        var source=new DiffuserVisionTest.World();var field=new EyeRayPerceptionTest.Field();source.field=field;
        for(int y=63;y<=66;y++)field.blocks.put(new BlockPos(0,y,12),"minecraft:oak_log");
        for(int x=-2;x<=2;x++)for(int z=10;z<=14;z++)field.blocks.put(new BlockPos(x,67,z),"minecraft:oak_leaves");
        for(int y=63;y<=66;y++)source.blocks.put(new BlockPos(0,y,12),"protected");
        var search=ConceptGrowSearch.walkToConcept(source,ConceptGrowSearchTest.START,42,"TREE");
        var journal=search.recordTo(logs,"getto_concept","near-trunk");var result=ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state(),result.toString());assertNotEquals(ConceptGrowSearchTest.START,search.goal());
        var target=result.getAsJsonObject("attended_region");assertTrue(target.get("activation").getAsDouble()>=SpatialConcept.named("TREE").threshold());
        assertEquals("first_usable_approach",result.get("target_selection").getAsString());
        assertEquals(.487,result.get("selected_concept_activation").getAsDouble());
        assertTrue(search.executionRoute().stream().allMatch(e->e.travel()&&e.breaks().isEmpty()&&e.requiredSupports().isEmpty()));
        var request=ConceptApproachTrial.walkingRequest(search);assertEquals(.2,request.radius());
        assertFalse(request.allowDigging());assertFalse(request.allowPlacement());assertEquals(Vec3d.ofBottomCenter(search.goal()),request.point());
        int reads=source.reads;search.prepareForExecution();
        assertDoesNotThrow(()->ConceptApproachTrial.walkingRequest(search));assertEquals(reads,source.reads);
        assertEquals("preview",search.state());assertEquals(1,result.get("concept_candidate_count").getAsInt());
        assertEquals(0,result.get("concept_selection_attempt_window").getAsInt());
        assertFalse(result.get("post_search_validation").getAsBoolean());
        search.closeReplay();assertTrue(journal.awaitWrites());
        var rows=Files.readAllLines(journal.path()).stream().map(s->JsonParser.parseString(s).getAsJsonObject()).toList();
        var first=rows.stream().filter(r->r.get("event").getAsString().equals("concept_candidate")).findFirst().orElseThrow();
        var selected=rows.stream().filter(r->r.get("event").getAsString().equals("concept_destination_selected")).findFirst().orElseThrow();
        for(String axis:List.of("x","y","z"))assertEquals(first.getAsJsonObject("data").get(axis),selected.getAsJsonObject("data").get(axis));
        assertTrue(rows.stream().filter(r->r.get("seq").getAsInt()>first.get("seq").getAsInt()).noneMatch(r->
            Set.of("proposal_rejected","route_assessed","route_concept_update").contains(r.get("event").getAsString())));
        var report=com.wavy.andynative.record.FrozenDiffuserArchive.inspect(logs,search.goal(),"near-image").get(20,java.util.concurrent.TimeUnit.SECONDS);
        assertEquals(target,report.getAsJsonObject("selected_destination").get("attended_region"));
        var archive=JsonParser.parseString(Files.readString(Path.of(report.get("archive").getAsString()))).getAsJsonObject();
        assertTrue(archive.getAsJsonArray("observations").asList().stream().anyMatch(e->e.getAsJsonObject().get("decision").getAsString().contains("below completion threshold")));
        field.blocks.clear();search.prepareForExecution();ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state());assertDoesNotThrow(()->ConceptApproachTrial.walkingRequest(search));
    }
    @Test void aCloseRecognizedSourceCanStillWinWithoutAnInventedWalk() {
        var source=new DiffuserVisionTest.World();var field=new EyeRayPerceptionTest.Field();
        field.blocks.put(new BlockPos(0,64,2),"minecraft:oak_log");field.blocks.put(new BlockPos(0,65,2),"minecraft:oak_leaves");source.field=field;
        var search=ConceptGrowSearch.walkToTree(source,ConceptGrowSearchTest.START,42);var result=ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state(),result.toString());assertEquals(ConceptGrowSearchTest.START,search.goal());
        assertTrue(search.executionRoute().isEmpty());
        assertEquals(search.destinationView().eye().subtract(0,search.destinationView().eyeHeight(),0),ConceptApproachTrial.walkingRequest(search).point());
    }
    @Test void attentionAllowsLateralDetoursAroundProtectedWalls() throws Exception {
        for(long seed:new long[]{42,1735406627}) {
            var source=new DiffuserVisionTest.World();var field=new EyeRayPerceptionTest.Field();source.field=field;
            for(int y=63;y<=66;y++) {
                field.blocks.put(new BlockPos(0,y,12),"minecraft:oak_log");
                source.blocks.put(new BlockPos(0,y,12),"protected");
            }
            for(int x=-2;x<=2;x++)for(int z=10;z<=14;z++)field.blocks.put(new BlockPos(x,67,z),"minecraft:oak_leaves");
            var wall=new HashSet<BlockPos>();
            for(int x=-2;x<=2;x++)for(int y=63;y<=64;y++)wall.add(new BlockPos(x,y,4));
            for(var p:wall) {source.blocks.put(p,"protected");field.blocks.put(p,"minecraft:stone");}
            var search=ConceptGrowSearch.walkToConcept(source,ConceptGrowSearchTest.START,seed,"TREE");
            var journal=search.recordTo(Path.of("build","attention-detour"),"attention_detour","seed"+seed);
            var result=ConceptGrowSearchTest.finish(search);
            search.closeReplay();assertTrue(journal.awaitWrites());
            assertEquals("preview",search.state(),"seed "+seed+": "+result);
            assertTrue(search.executionRoute().stream().anyMatch(e->Math.abs(e.to().getX())>2),"must detour around the protected wall");
            assertTrue(search.executionRoute().stream().allMatch(e->e.travel()&&e.breaks().isEmpty()&&e.requiredSupports().isEmpty()));
            assertTrue(result.get("selected_close_activation").getAsDouble()>=SpatialConcept.named("TREE").threshold());
            assertEquals("TREE",result.get("attention_concept").getAsString());
        }
    }
    @Test void seeingAnUnreachableDistantTreeCannotBeReportedAsArrival() {
        var source=new DiffuserVisionTest.World();source.field=EyeRayPerceptionTest.tree();
        source.corridor=new HashSet<>();source.open(0,0);
        var search=ConceptGrowSearch.walkToTree(source,ConceptGrowSearchTest.START,42);
        var result=ConceptGrowSearchTest.finish(search);
        assertFalse(result.get("found").getAsBoolean());assertNull(search.goal());
        assertEquals(0,result.get("concept_candidate_count").getAsInt());assertTrue(source.blocks.isEmpty());
    }
    @Test void yieldedCandidateChecksDoNotMakeTheRetriedCorridorADominatedDuplicate() throws Exception {
        var source=new DiffuserVisionTest.World();source.field=EyeRayPerceptionTest.tree();
        var search=ConceptGrowSearch.walkToTree(source,ConceptGrowSearchTest.START,42);
        var wf=ConceptGrowSearch.class.getDeclaredField("world");wf.setAccessible(true);var world=(GrowWorld)wf.get(search);
        var rf=ConceptGrowSearch.class.getDeclaredField("root");rf.setAccessible(true);var root=rf.get(search);
        var cf=ConceptGrowSearch.class.getDeclaredField("conceptConsiderations");cf.setAccessible(true);
        var target=ConceptGrowSearchTest.START.south(2);boolean[] interrupted={false};
        cf.set(search,new LinkedHashMap<String,JsonObject>() {
            @Override public JsonObject put(String key,JsonObject value) {
                var old=super.put(key,value);
                if(!interrupted[0]&&value.get("z").getAsInt()==target.getZ()) {
                    interrupted[0]=true;world.slice(0,Set.of());
                }
                return old;
            }
        });
        world.slice(Long.MAX_VALUE,Set.of());
        var from=new com.wavy.andynative.conceptpath.ConceptNodeGenerator.Node(com.wavy.andynative.conceptpath.ConceptProbe.at(world,ConceptGrowSearchTest.START),0,"source");
        var to=new com.wavy.andynative.conceptpath.ConceptNodeGenerator.Node(com.wavy.andynative.conceptpath.ConceptProbe.at(world,target),0,"endpoint");
        var edge=GrowEdgeGenerator.connect(world,from,to).getFirst();
        var accept=ConceptGrowSearch.class.getDeclaredMethod("accept",root.getClass(),GrowEdge.class);accept.setAccessible(true);
        world.slice(Long.MAX_VALUE,Set.of());
        var error=assertThrows(java.lang.reflect.InvocationTargetException.class,()->accept.invoke(search,root,edge));
        assertInstanceOf(GrowWorld.SliceEnd.class,error.getCause());assertTrue(interrupted[0]);
        var vf=ConceptGrowSearch.class.getDeclaredField("visited");vf.setAccessible(true);
        assertTrue(((Map<?,?>)vf.get(search)).isEmpty(),"an interrupted eligibility check must not commit duplicate dominance");
        world.slice(Long.MAX_VALUE,Set.of());assertDoesNotThrow(()->accept.invoke(search,root,edge));
        var candidates=ConceptGrowSearch.class.getDeclaredField("conceptCandidates");candidates.setAccessible(true);
        assertTrue(((Map<?,?>)candidates.get(search)).containsKey(target),"retry must complete the near-target candidate instead of discarding it");
    }
}
