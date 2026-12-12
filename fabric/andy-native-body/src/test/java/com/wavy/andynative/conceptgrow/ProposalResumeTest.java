package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.conceptpath.ConceptProbe;
import java.util.*;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class ProposalResumeTest {
    static final BlockPos START=ConceptGrowSearchTest.START;
    @Test void perceptualCompletionKeepsOnlyTheFirstUsablePrefixOfALongerProposal() {
        var source=new DiffuserVisionTest.World();var field=new com.wavy.andynative.perception.EyeRayPerceptionTest.Field();source.field=field;
        for(int x=-1;x<=1;x++)for(int y=64;y<=65;y++)field.blocks.put(new BlockPos(x,y,6),"minecraft:oak_leaves");
        var world=new GrowWorld(source);var goal=START.south(12);
        var edge=new GrowEdge(GrowEdge.Skill.RUN,START,goal,Set.of(),Set.of(),List.of(ConceptProbe.at(world,START),ConceptProbe.at(world,goal)),0,0,0);
        edge=DiffuserPerception.dense(edge,world);var initial=world.initialPerception(START).attend(SpatialConcept.named("TREE"));
        var cursor=new DiffuserPerception.Cursor(initial,edge,Set.of(),Set.of(),s->{},true,true,s->s.attention().reached());
        DiffuserPerception.Trace trace=null;
        for(int i=0;i<20&&trace==null;i++){world.slice(Long.MAX_VALUE,Set.of());try{trace=cursor.run(world);}catch(GrowWorld.SliceEnd end){}}
        assertNotNull(trace);var prefix=cursor.prefix();assertTrue(prefix.to().getZ()<goal.getZ());
        assertTrue(trace.at(prefix.to()).attention().reached());assertNull(trace.at(goal));
        assertEquals(prefix.to(),prefix.evidence().getLast().position());
    }
    @Test void conceptIntervalsResumeWithoutRepeatingCompletedEditsOrChangingTheirCost() {
        class World extends ConceptGrowSearchTest.World {
            boolean armed;int firstReads;
            @Override public double breakCost(BlockPos p) {
                if(p.equals(START.east()))firstReads++;
                if(armed&&p.equals(START.east(2))){armed=false;throw new GrowWorld.SliceEnd();}
                return super.breakCost(p);
            }
        }
        var source=new World();var baseline=new World();
        for(var world:List.of(source,baseline))for(int x=1;x<=2;x++)world.blocks.put(START.east(x),"dirt");
        var edge=new GrowEdge(GrowEdge.Skill.DIG_SIDE,START,START.east(2),Set.of(START.east(),START.east(2)),Set.of(),
            List.of(ConceptProbe.at(source,START),ConceptProbe.at(source,START.east()),ConceptProbe.at(source,START.east(2))),0,0,0);
        var cursor=new ConceptTrace.Cursor(edge,null,null,START.east(2),Set.of(),ConceptModel.defaults(),new DiffuserPerception.Trace(Map.of()));
        source.armed=true;assertThrows(GrowWorld.SliceEnd.class,()->cursor.run(source));assertEquals(2,cursor.index);
        var first=cursor.updates.getFirst();var actual=cursor.run(source);
        var expected=ConceptTrace.plan(edge,null,null,START.east(2),baseline,Set.of(),ConceptModel.defaults());
        assertEquals(expected.stream().map(p->p.score().json()).toList(),actual.stream().map(p->p.score().json()).toList());
        assertEquals(baseline.firstReads,source.firstReads);assertTrue(actual.stream().flatMap(p->p.updates().stream()).anyMatch(u->u==first));
    }
    @Test void everyPerceptionYieldResumesAtTheNextSampleWithoutAdvancingHistoryTwice() {
        var source=new DiffuserVisionTest.World();var world=new GrowWorld(source);var goal=START.south(12);
        var edge=new GrowEdge(GrowEdge.Skill.RUN,START,goal,Set.of(),Set.of(),
            List.of(ConceptProbe.at(world,START),ConceptProbe.at(world,goal)),0,0,0);
        edge=DiffuserPerception.dense(edge,world);var initial=world.initialPerception(START).attend(SpatialConcept.named("TREE"));
        var states=new ArrayList<DiffuserPerception.State>();
        var cursor=new DiffuserPerception.Cursor(initial,edge,Set.of(),Set.of(),s->{states.add(s);world.slice(0,Set.of());},true,true);
        DiffuserPerception.Trace result=null;int yields=0;
        while(result==null && yields<30) {
            world.slice(Long.MAX_VALUE,Set.of());
            try{result=cursor.run(world);}catch(GrowWorld.SliceEnd end){yields++;}
        }
        assertNotNull(result);assertEquals(edge.evidence().size(),states.size());assertTrue(yields>2);
        assertEquals(states.size(),states.stream().map(s->s.pose().eye()).distinct().count());
        assertEquals(250+12/4.3*1000,result.at(goal).virtualMs(),12);
    }
    @Test void interruptedEligibilityDoesNotReplayEarlierAssessmentsOrSensorStates(@org.junit.jupiter.api.io.TempDir java.nio.file.Path logs) throws Exception {
        var source=new DiffuserVisionTest.World();source.field=com.wavy.andynative.perception.EyeRayPerceptionTest.tree();
        var search=ConceptGrowSearch.walkToTree(source,START,42);var journal=search.recordTo(logs,"resume","resume");
        var wf=ConceptGrowSearch.class.getDeclaredField("world");wf.setAccessible(true);var world=(GrowWorld)wf.get(search);
        var rf=ConceptGrowSearch.class.getDeclaredField("root");rf.setAccessible(true);var root=rf.get(search);
        var cf=ConceptGrowSearch.class.getDeclaredField("conceptConsiderations");cf.setAccessible(true);boolean[] armed={true};
        cf.set(search,new LinkedHashMap<String,com.google.gson.JsonObject>() {
            @Override public com.google.gson.JsonObject put(String key,com.google.gson.JsonObject value) {
                var old=super.put(key,value);
                if(armed[0]&&value.get("z").getAsInt()==2){armed[0]=false;world.slice(0,Set.of());}
                return old;
            }
        });
        world.slice(Long.MAX_VALUE,Set.of());
        var from=new com.wavy.andynative.conceptpath.ConceptNodeGenerator.Node(ConceptProbe.at(world,START),0,"from");
        var to=new com.wavy.andynative.conceptpath.ConceptNodeGenerator.Node(ConceptProbe.at(world,START.south(2)),0,"to");
        var edge=GrowEdgeGenerator.connect(world,from,to).getFirst();
        var accept=ConceptGrowSearch.class.getDeclaredMethod("accept",root.getClass(),GrowEdge.class);accept.setAccessible(true);
        world.slice(Long.MAX_VALUE,Set.of());var interrupted=assertThrows(java.lang.reflect.InvocationTargetException.class,()->accept.invoke(search,root,edge));
        assertInstanceOf(GrowWorld.SliceEnd.class,interrupted.getCause());assertFalse(armed[0]);int reads=source.reads;
        world.slice(Long.MAX_VALUE,Set.of());assertDoesNotThrow(()->accept.invoke(search,root,edge));assertEquals(reads,source.reads);
        search.advance(Long.MAX_VALUE);assertEquals("preview",search.state());search.closeReplay();assertTrue(journal.awaitWrites());
        var rows=java.nio.file.Files.readAllLines(journal.path()).stream().map(s->com.google.gson.JsonParser.parseString(s).getAsJsonObject()).toList();
        var views=rows.stream().filter(r->r.get("event").getAsString().equals("diffuser_raw_view")).map(r->r.getAsJsonObject("data").get("source_sample_id").getAsLong()).toList();
        assertEquals(views.size(),new HashSet<>(views).size());
        var assessments=rows.stream().filter(r->r.get("event").getAsString().equals("route_assessed")).map(r->r.getAsJsonObject("data").get("id").getAsLong()).toList();
        assertEquals(assessments.size(),new HashSet<>(assessments).size());
        assertTrue(rows.stream().filter(r->r.get("event").getAsString().equals("diffuser_perception_sample")).noneMatch(r->r.getAsJsonObject("data").has("view")));
    }
}
