package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptWorld;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class ConceptGrowSearchTest {
    @Test void breakableWallSelectsDigsideAndAnUnbreakableWallCannotBecomeRun() {
        World world=new World(); BlockPos wall=START.east(2), goal=START.east(4);
        world.blocks.put(wall,"dirt"); world.blocks.put(wall.up(),"dirt");
        var from=new com.wavy.andynative.conceptpath.ConceptNodeGenerator.Node(
            com.wavy.andynative.conceptpath.ConceptProbe.at(world,START),0,"start");
        var to=new com.wavy.andynative.conceptpath.ConceptNodeGenerator.Node(
            com.wavy.andynative.conceptpath.ConceptProbe.at(world,goal),0,"goal");
        var edge=GrowEdgeGenerator.connect(world,from,to).getFirst();
        assertEquals(GrowEdge.Skill.DIG_SIDE,edge.skill());
        assertTrue(edge.breaks().containsAll(Set.of(wall,wall.up())));
        assertEquals(1,RouteConcepts.evaluate(edge,null,goal,world,Set.of())
            .concepts().get("DIGSIDE").activation());
        world.blocks.put(wall,"protected");
        assertTrue(GrowEdgeGenerator.connect(world,from,to).isEmpty());
    }
    static final BlockPos START=new BlockPos(0,63,0);
    static JsonObject finish(ConceptGrowSearch search) {
        for(int i=0;i<950 && search.running();i++) search.advance(Long.MAX_VALUE);
        return search.snapshot("test","minecraft:overworld");
    }
    @Test void arbitraryAngleOpenTravelHasTwoNodesAndNoWorldMutation() {
        World world=new World(); var search=new ConceptGrowSearch(world,START,START.add(40,0,13),42);
        var result=finish(search);
        assertEquals("preview",result.get("state").getAsString(),result.toString());
        assertEquals(2,result.getAsJsonArray("nodes").size());
        assertFalse(result.get("executed").getAsBoolean()); assertFalse(result.get("voxel_search_used").getAsBoolean());
        assertEquals(0,world.blocks.size());
        assertEquals("conceptgrow",result.getAsJsonObject("graph").get("channel").getAsString());
    }
    @Test void shaftRetainsMotorBoundaryAfterSurfaceApproach() {
        World world=new World(); BlockPos goal=START.add(4,-4,0);
        world.blocks.put(goal.up(3),"dirt"); world.blocks.put(goal.up(2),"dirt");
        world.blocks.put(goal.up(),"air"); world.blocks.put(goal,"air");
        var result=finish(new ConceptGrowSearch(world,START,goal,7));
        assertEquals("preview",result.get("state").getAsString(),result.toString());
        var steps=result.getAsJsonArray("steps");
        assertTrue(steps.size()>=2,result.toString());
        assertEquals("RUN",steps.get(0).getAsJsonObject().get("skill").getAsString());
        assertTrue(steps.asList().stream().skip(1).allMatch(v -> v.getAsJsonObject().get("skill").getAsString().equals("DIG_DOWN")));
        assertEquals(59,steps.get(steps.size()-1).getAsJsonObject().getAsJsonObject("to").get("y").getAsInt());
        assertTrue(result.getAsJsonArray("nodes").size()>=3); assertEquals(4,world.blocks.size());
    }
    @Test void aProtectedWallCannotBeReturnedAsAnExecutableRun() {
        World world=new World(); world.corridor=new HashSet<>(); world.open(0,0); world.open(6,0);
        var result=finish(new ConceptGrowSearch(world,START,START.east(6),42));
        assertFalse(result.get("found").getAsBoolean(),result.toString());
    }
    @Test void unknownGoalAndMissingDigLandingCannotProduceAUsableRoute() {
        World unknown=new World(); unknown.unknown=START.add(2,0,0);
        assertEquals("unavailable",finish(new ConceptGrowSearch(unknown,START,unknown.unknown,1)).get("state").getAsString());
        World empty=new World(); BlockPos goal=START.down(4); empty.noSupport=goal.down();
        var result=finish(new ConceptGrowSearch(empty,START,goal,1));
        assertFalse(result.get("found").getAsBoolean(),result.toString());
    }
    @Test void aChangedWallInvalidatesAnObservedCorridor() {
        World world=new World(); var search=new ConceptGrowSearch(world,START,START.add(8,0,0),42);
        search.advance(Long.MAX_VALUE);
        assertTrue(search.snapshot("test","minecraft:overworld").get("found").getAsBoolean());
        world.blocks.put(START.add(4,0,0),"protected");
        var result=finish(search);
        assertEquals("terrain_changed",result.get("state").getAsString(),result.toString());
        assertFalse(result.get("found").getAsBoolean());
    }
    @Test void weightedBranchesChargeOnlyTheirDominantConcept() {
        World world=new World(); world.blocks.put(START.east(24),"protected");
        var search=new ConceptGrowSearch(world,START,START.east(24),42);
        boolean explained=false;
        for(int i=0;i<950 && search.running();i++) {
            search.advance(Long.MAX_VALUE); var frame=search.snapshot("test","minecraft:overworld");
            for(var element:frame.getAsJsonArray("candidate_states")) {
                var c=element.getAsJsonObject();
                if(!c.has("assessment")) continue;
                var score=c.getAsJsonObject("assessment");
                double charged=score.getAsJsonObject("concepts").asMap().values().stream()
                    .mapToDouble(v -> v.getAsJsonObject().get("charged_cost").getAsDouble()).sum();
                assertEquals(score.get("dislike").getAsDouble(),charged,1e-9);
                explained |= c.get("state").getAsString().equals("active") && c.has("expansion_cost");
            }
        }
        assertTrue(explained);
        assertFalse(search.snapshot("test","minecraft:overworld").get("found").getAsBoolean());
    }
    @Test void changedConceptEvidenceAlsoInvalidatesACachedPreview() {
        World world=new World(); var search=new ConceptGrowSearch(world,START,START.add(40,0,0),42);
        search.advance(Long.MAX_VALUE); world.boundary=true;
        var result=finish(search);
        assertEquals("terrain_changed",result.get("state").getAsString());
        assertFalse(result.get("found").getAsBoolean());
        assertTrue(result.getAsJsonObject("graph").get("clear").getAsBoolean());
    }
    @Test void recordedSeedReproducesCandidateGenerationAndCosts() {
        var a=finish(new ConceptGrowSearch(new World(),START,START.add(12,0,7),123));
        var b=finish(new ConceptGrowSearch(new World(),START,START.add(12,0,7),123));
        assertEquals(a,b);
    }
    @Test void smallRealtimeSlicesStillFindTheDirectArbitraryAngleRoute() {
        var search=new ConceptGrowSearch(new World(),START,START.add(40,0,13),42);
        for(int i=0;i<950 && search.running();i++) search.advance(System.nanoTime()+4_000_000L);
        var result=search.snapshot("test","minecraft:overworld");
        assertEquals("preview",result.get("state").getAsString(),result.toString());
        assertEquals(2,result.getAsJsonArray("nodes").size());
    }
    @Test void cancellationStopsGrowthAndExpiredTickDoesNotClaimNoRoute() {
        var search=new ConceptGrowSearch(new World(),START,START.add(12,0,7),1);
        search.advance(0); assertTrue(search.running());
        assertFalse(search.snapshot("test","minecraft:overworld").get("found").getAsBoolean());
        search.cancel("user"); var before=search.snapshot("test","minecraft:overworld"); search.advance(Long.MAX_VALUE);
        assertEquals(before,search.snapshot("test","minecraft:overworld"));
    }
    @Test void majorConceptChangeKeepsStraightTravelInOneSegment() {
        World world=new World(); world.boundary=true;
        var result=finish(new ConceptGrowSearch(world,START,START.add(40,0,0),42));
        assertEquals("preview",result.get("state").getAsString(),result.toString());
        assertEquals(2,result.getAsJsonArray("nodes").size());
        assertEquals(1,result.getAsJsonArray("steps").size());
    }
    static class World implements ConceptWorld {
        final Map<BlockPos,String> blocks=new HashMap<>(); Set<BlockPos> corridor;
        BlockPos unknown,noSupport; boolean boundary; int slope;
        void open(int x,int z) { corridor.add(new BlockPos(x,63,z)); corridor.add(new BlockPos(x,64,z)); }
        String material(BlockPos p) {
            if(blocks.containsKey(p)) return blocks.get(p);
            if(corridor!=null) return corridor.contains(p) ? "air" : "protected";
            return p.getY()>=surface(p.getX(),p.getZ()).getY() ? "air" : "stone";
        }
        public boolean known(BlockPos p) { return !p.equals(unknown) && Math.abs(p.getX())<150 && Math.abs(p.getZ())<150; }
        public boolean passable(BlockPos p) { return known(p) && material(p).equals("air"); }
        public boolean support(BlockPos p) { return known(p) && !p.equals(noSupport) && !passable(p); }
        public boolean dry(BlockPos p) { return known(p); }
        public double breakCost(BlockPos p) { return !known(p) || material(p).equals("protected") ? Double.POSITIVE_INFINITY
            : passable(p) ? 0 : material(p).equals("dirt") ? 1 : 3; }
        public BlockPos surface(int x,int z) { return new BlockPos(x,63+(slope==0 ? 0 : slope*x/23),z); }
        public JsonObject features(BlockPos p) {
            boolean cave=p.getY()<(63+(slope==0 ? 0 : slope*p.getX()/23)) || boundary && p.getX()>=20;
            JsonObject f=new JsonObject(); f.addProperty("coverage",known(p) ? 1 : 0);
            f.addProperty("sky",cave ? 0 : 1); f.addProperty("neighbor_sky",cave ? 0 : 1); f.addProperty("terrain",cave ? 0 : 1);
            f.addProperty("burial",cave ? 1 : 0); f.addProperty("enclosure",cave ? 1 : 0); f.addProperty("geology",cave ? 1 : 0); return f;
        }
    }
}
