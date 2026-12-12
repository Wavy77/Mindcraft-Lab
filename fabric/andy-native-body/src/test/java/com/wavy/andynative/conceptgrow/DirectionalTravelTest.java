package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptNodeGenerator;
import com.wavy.andynative.conceptpath.ConceptProbe;
import com.wavy.andynative.conceptpath.ConceptWorld;
import java.util.LinkedHashMap;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class DirectionalTravelTest {
    static final BlockPos START=new BlockPos(0,80,0);
    static final class PerceptionOnly implements ConceptWorld {
        boolean up, valley, allAir; int safetyReads;
        public boolean known(BlockPos p) { return true; }
        public boolean passable(BlockPos p) { safetyReads++; return allAir || p.getY() >= surface(p.getX(),p.getZ()).getY(); }
        public boolean support(BlockPos p) { safetyReads++; return p.getY() < surface(p.getX(),p.getZ()).getY(); }
        public boolean dry(BlockPos p) { safetyReads++; return true; }
        public double breakCost(BlockPos p) { safetyReads++; return Double.POSITIVE_INFINITY; }
        public BlockPos surface(int x,int z) {
            int offset=valley ? -Math.min(x,12-x)/2 : up ? x/4 : -x/23;
            return new BlockPos(x,80+offset,z);
        }
        public JsonObject features(BlockPos p) {
            JsonObject f=new JsonObject(); f.addProperty("coverage",1); f.addProperty("sky",1);
            f.addProperty("neighbor_sky",1); f.addProperty("terrain",1); return f;
        }
    }
    static GrowEdge travel(ConceptWorld world,BlockPos a,BlockPos b) {
        var from=new ConceptNodeGenerator.Node(ConceptProbe.at(world,a),0,"source");
        var to=new ConceptNodeGenerator.Node(ConceptProbe.at(world,b),0,"goal");
        return GrowEdgeGenerator.connect(world,from,to).getFirst();
    }
    @Test void shallowDownhillRetainsOneMacroRunWithBodyClearanceChecks() {
        var source=new PerceptionOnly(); var world=new GrowWorld(source);
        var edge=travel(world,START,new BlockPos(23,79,16));
        assertEquals(GrowEdge.Skill.RUN,edge.skill()); assertTrue(edge.descent()>0);
        assertTrue(edge.breaks().isEmpty()); assertTrue(edge.requiredSupports().isEmpty());
        assertTrue(source.safetyReads > 0);
        var score=RouteConcepts.evaluate(edge,null,edge.to(),world,Set.of());
        assertEquals(1,score.concepts().get("SURFACE").activation());
        assertTrue(score.concepts().get("DOWNHILL").activation()>0);
        assertTrue(score.dislike()<.1*Math.sqrt(edge.from().getSquaredDistance(edge.to())));
    }
    @Test void uphillSelectsAscendingAndLongerEpisodesStrengthenActivation() {
        var world=new PerceptionOnly(); world.up=true;
        var first=travel(world,START,START.add(12,3,5));
        var second=travel(world,first.to(),first.to().add(12,3,5));
        var a=RouteConcepts.evaluate(first,null,second.to(),world,Set.of());
        var b=RouteConcepts.evaluate(second,first,a,second.to(),world,Set.of());
        var c=RouteConcepts.context(first,null,null,second.to());
        var motor=ConceptModel.defaults().motor(c,ConceptModel.defaults().evaluate(c));
        assertEquals(GrowEdge.Skill.ASCENDING,motor);
        assertTrue(a.concepts().get("UPHILL").activation()>0);
        assertTrue(a.concepts().get("GOINGUP").activation()>0);
        assertTrue(b.concepts().get("UPHILL").activation()>a.concepts().get("UPHILL").activation());
        assertEquals("GOINGUP",a.dominant());
        assertEquals(a.concepts().get("GOINGUP").cost(),a.dislike(),1e-9);
        assertEquals("[\"W\",\"SPRINT\",\"JUMP\"]",TravelIntent.json(first.withSkill(motor)).get("held").toString());
    }
    @Test void riseAndDescentCanCoactivateOnOneRollingSegment() {
        var world=new PerceptionOnly(); world.valley=true;
        var edge=travel(world,START,START.east(12));
        var score=RouteConcepts.evaluate(edge,null,edge.to(),world,Set.of());
        assertEquals(GrowEdge.Skill.RUN,edge.skill());
        var phases=ConceptTrace.plan(edge,null,null,edge.to(),world,Set.of(),ConceptModel.defaults());
        assertTrue(phases.stream().anyMatch(p -> p.edge().skill()==GrowEdge.Skill.ASCENDING));
        assertTrue(phases.stream().anyMatch(p -> p.edge().skill()==GrowEdge.Skill.RUN));
        assertTrue(score.concepts().get("UPHILL").activation()>0);
        assertTrue(score.concepts().get("DOWNHILL").activation()>0);
        assertTrue(score.concepts().get("GOINGUP").activation()>0);
        assertEquals(score.dislike(),score.json().getAsJsonObject("concepts").asMap().values().stream()
            .mapToDouble(v -> v.getAsJsonObject().get("charged_cost").getAsDouble()).sum(),1e-9);
    }
    @Test void dominantCostDoesNotStackAndTiesAreDeterministic() {
        var values=new LinkedHashMap<String,RouteConcepts.Value>();
        values.put("SURFACE",new RouteConcepts.Value(1,0,"context"));
        values.put("UPHILL",new RouteConcepts.Value(.8,2,"slope"));
        values.put("OFFDIRECTION",new RouteConcepts.Value(.2,8,"away"));
        values.put("SWITCHMOTOR",new RouteConcepts.Value(1,8,"switch"));
        values.put("INACTIVE",new RouteConcepts.Value(0,100,"inactive"));
        var score=new RouteConcepts.Score(3,values);
        assertEquals("OFFDIRECTION",score.dominant()); assertEquals(8,score.dislike()); assertEquals(11,score.total());
        assertEquals(0,score.json().getAsJsonObject("concepts").getAsJsonObject("UPHILL").get("charged_cost").getAsDouble());
    }
    @Test void waypointProgressIgnoresHeightAndDistinguishesStallsFromSuccess() {
        assertEquals(TravelIntent.Progress.MOVING,TravelIntent.progress(0,0,10,0,5,0,false));
        assertEquals(TravelIntent.Progress.REACHED,TravelIntent.progress(0,0,10,0,9.5,0,true));
        assertEquals(TravelIntent.Progress.PASSED,TravelIntent.progress(0,0,10,0,12,.2,false));
        assertEquals(TravelIntent.Progress.MOVING,TravelIntent.progress(0,0,10,0,12,5,false));
        assertEquals(TravelIntent.Progress.STALLED,TravelIntent.progress(0,0,10,0,5,0,true));
    }
    @Test void fullSearchKeepsContinuousDownhillRunTogether() {
        ConceptGrowSearchTest.World world=new ConceptGrowSearchTest.World(); world.slope=-23;
        var goal=new BlockPos(23,40,16);
        var result=ConceptGrowSearchTest.finish(new ConceptGrowSearch(world,new BlockPos(0,63,0),goal,42));
        assertEquals("preview",result.get("state").getAsString(),result.toString());
        assertEquals(2,result.getAsJsonArray("nodes").size());
        assertEquals(1,result.getAsJsonArray("steps").size());
        assertEquals("RUN",result.getAsJsonArray("steps").get(0).getAsJsonObject().get("skill").getAsString());
        assertFalse(result.get("executed").getAsBoolean());
    }
    @Test void fullSearchUsesAscendingForUphillWithoutExcavation() {
        ConceptGrowSearchTest.World world=new ConceptGrowSearchTest.World(); world.slope=2;
        var goal=new BlockPos(23,65,16);
        var result=ConceptGrowSearchTest.finish(new ConceptGrowSearch(world,new BlockPos(0,63,0),goal,42));
        assertEquals("preview",result.get("state").getAsString(),result.toString());
        assertTrue(result.getAsJsonArray("nodes").size()>=3,result.toString());
        var step=result.getAsJsonArray("steps").asList().stream().map(v -> v.getAsJsonObject())
            .filter(v -> v.get("skill").getAsString().equals("ASCENDING")).findFirst().orElseThrow();
        assertEquals(0,step.getAsJsonObject("concepts").getAsJsonObject("TUNNELING").get("activation").getAsDouble());
    }
    @Test void travelDoesNotApplyASafeFallHeightLimit() {
        var world=new PerceptionOnly(); world.allAir=true;
        var edge=travel(world,START,START.add(23,-20,16));
        assertEquals(GrowEdge.Skill.RUN,edge.skill());
        assertTrue(edge.descent()>=20); assertTrue(world.safetyReads>0);
    }
    @Test void equalHeightEndpointsStillActivateAscendingBeforeAnIntermediateStep() {
        var world=new ConceptGrowSearchTest.World() {
            @Override public BlockPos surface(int x,int z) { return new BlockPos(x,x>=2 && x<=3 ? 64 : 63,z); }
        };
        var start=new BlockPos(0,63,0); var goal=start.east(4);
        var edge=travel(world,start,goal);
        assertEquals(1,edge.rise()); assertEquals(1,edge.descent());
        var phases=ConceptTrace.plan(edge,null,null,goal,world,Set.of(),ConceptModel.defaults());
        var ascent=phases.stream().filter(p -> p.edge().skill()==GrowEdge.Skill.ASCENDING).findFirst().orElseThrow();
        assertEquals(start.east(),ascent.edge().from());
        assertTrue(ascent.startTriggers().stream().anyMatch(s -> s.contains("motor intent")));
        var search=new ConceptGrowSearch(world,start,goal,42);
        assertEquals("preview",ConceptGrowSearchTest.finish(search).get("state").getAsString());
        assertTrue(search.executionRoute().stream().anyMatch(e -> e.skill()==GrowEdge.Skill.ASCENDING));
    }
    @Test void anEndpointAboveTheSurfaceCannotInventAnAscentIntoAir() {
        var world=new ConceptGrowSearchTest.World(); var start=ConceptGrowSearchTest.START;
        for(var goal:java.util.List.of(start.east().up(),start.east(4).up())) {
            var from=new ConceptNodeGenerator.Node(ConceptProbe.at(world,start),0,"source");
            var to=new ConceptNodeGenerator.Node(ConceptProbe.at(world,goal),0,"requested endpoint");
            assertTrue(GrowEdgeGenerator.connect(world,from,to).isEmpty(),goal.toString());
        }
    }
    @Test void grassPlantsCannotSupplyAnUphillStepButSolidTerrainCan() {
        var start=ConceptGrowSearchTest.START;
        var world=new ConceptGrowSearchTest.World() {
            @Override public boolean passable(BlockPos p) {
                return java.util.Set.of("air","short_grass","tall_grass").contains(material(p));
            }
        };
        world.blocks.put(start.east(),"short_grass");
        world.blocks.put(start.east(2),"tall_grass");
        world.blocks.put(start.east(2).up(),"tall_grass");
        var edge=travel(world,start,start.east(4));
        var phases=ConceptTrace.plan(edge,null,null,edge.to(),world,Set.of(),ConceptModel.defaults());
        assertTrue(phases.stream().allMatch(p -> p.edge().skill()==GrowEdge.Skill.RUN));
        assertTrue(phases.stream().flatMap(p -> p.updates().stream())
            .allMatch(u -> u.score().concepts().get("GOINGUP").activation()==0));
        var from=new ConceptNodeGenerator.Node(ConceptProbe.at(world,start),0,"source");
        var goal=start.east().up();
        var to=new ConceptNodeGenerator.Node(ConceptProbe.at(world,goal),0,"endpoint");
        assertTrue(GrowEdgeGenerator.connect(world,from,to).isEmpty());
        world.blocks.put(start.east(),"grass_block");
        var step=travel(world,start,goal);
        var ascent=ConceptTrace.plan(step,null,null,goal,world,Set.of(),ConceptModel.defaults());
        assertTrue(ascent.stream().anyMatch(p -> p.edge().skill()==GrowEdge.Skill.ASCENDING));
    }
    @Test void caveStepUsesLocalTerrainRatherThanTheSurfaceAboveItsRoof() {
        var world=new ConceptGrowSearchTest.World() {
            @Override public JsonObject features(BlockPos p) {
                var f=new JsonObject(); f.addProperty("coverage",1); f.addProperty("burial",1);
                f.addProperty("enclosure",1); f.addProperty("geology",1); return f;
            }
            @Override public String material(BlockPos p) {
                return p.getY()<(p.getX()>=2 ? 64 : 63) || p.getY()>=67 ? "stone" : "air";
            }
            @Override public BlockPos surface(int x,int z) { return new BlockPos(x,90,z); }
        };
        var start=new BlockPos(0,63,0); var goal=new BlockPos(4,64,0);
        var phases=ConceptTrace.plan(travel(world,start,goal),null,null,goal,world,Set.of(),ConceptModel.defaults());
        var ascent=phases.stream().filter(p -> p.edge().skill()==GrowEdge.Skill.ASCENDING).findFirst().orElseThrow();
        assertEquals(start.east(),ascent.edge().from());
        assertTrue(ascent.edge().breaks().isEmpty());
    }
}
