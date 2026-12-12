package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class DiffusionLifecycleTest {
    @TempDir Path logs;
    @Test void directRouteStartsVerificationInTheSameSearchTick() {
        var start=ConceptGrowSearchTest.START;
        var search=new ConceptGrowSearch(new ConceptGrowSearchTest.World(),start,start.east(8),42);
        search.advance(Long.MAX_VALUE);
        var result=search.snapshot("test","minecraft:overworld");
        assertEquals("verifying",search.state(),result.toString());
        assertEquals(1,result.get("attempts").getAsInt());
        assertEquals(0,result.get("active").getAsInt());
        assertEquals("preview",ConceptGrowSearchTest.finish(search).get("state").getAsString());
    }
    @Test void anExpensiveFirstGoalStopsBothPreviewAndApproachSearch() throws Exception {
        var start=ConceptGrowSearchTest.START; var goal=start.east(4);
        var world=new ConceptGrowSearchTest.World();
        world.blocks.put(start.east(2),"dirt"); world.blocks.put(start.east(2).up(),"dirt");
        for(var search:List.of(new ConceptGrowSearch(world,start,goal,42),
            ConceptGrowSearch.forApproach(world,start,goal,42))) {
            var journal=search.recordTo(logs,"first-goal","breakable-wall");
            var result=ConceptGrowSearchTest.finish(search);
            search.closeReplay(); assertTrue(journal.awaitWrites());
            assertEquals("preview",result.get("state").getAsString(),result.toString());
            assertEquals("first_feasible",result.get("goal_selection").getAsString());
            assertTrue(search.executionRoute().stream().anyMatch(e -> e.skill()==GrowEdge.Skill.DIG_SIDE));
            var rows=events(journal.path());
            assertEquals(1,rows.stream().filter(r -> event(r,"route_selected")).count());
            assertEquals(1,rows.stream().filter(r -> event(r,"proposal_started")).count());
            assertFalse(rows.stream().anyMatch(r -> event(r,"refinement_finished")));
        }
    }
    @Test void supportedStepUpIsProposedBeforeFlatAlternatives() throws Exception {
        var start=ConceptGrowSearchTest.START;
        var goal=start.add(2,3,0);
        var step=start.add(1,1,0);
        var world=new ConceptGrowSearchTest.World();
        world.blocks.put(step.down(),"stone");
        var search=new ConceptGrowSearch(world,start,goal,42);
        var journal=search.recordTo(logs,"vertical","local-step");
        search.advance(Long.MAX_VALUE);
        search.closeReplay(); assertTrue(journal.awaitWrites());
        var rows=events(journal.path());
        var proposals=rows.stream().filter(r -> event(r,"proposal_started"))
            .map(r -> r.getAsJsonObject("data")).toList();
        assertEquals(goal.getY(),proposals.getFirst().get("y").getAsInt());
        var second=proposals.get(1);
        assertEquals(step.getX(),second.get("x").getAsInt());
        assertEquals(step.getY(),second.get("y").getAsInt());
        assertEquals(step.getZ(),second.get("z").getAsInt());
        assertTrue(rows.stream().filter(r -> event(r,"route_retained")).anyMatch(r ->
            r.getAsJsonObject("data").get("skill").getAsString().equals("ASCENDING")));
    }
    @Test void downhillThenUphillKeepsItsWinnerWithoutExhaustingSearchOrVerification() {
        var world=new ConceptGrowSearchTest.World() {
            @Override public BlockPos surface(int x,int z) {
                int[] profile={66,65,65,64,64,63,63,62,63};
                return new BlockPos(x,profile[Math.max(0,Math.min(x,profile.length-1))],z);
            }
            @Override public JsonObject features(BlockPos p) {
                var f=new JsonObject(); f.addProperty("coverage",1); f.addProperty("sky",1);
                f.addProperty("neighbor_sky",1); f.addProperty("terrain",1); return f;
            }
        };
        var search=new ConceptGrowSearch(world,world.surface(0,0),world.surface(8,0),42);
        var result=ConceptGrowSearchTest.finish(search);
        assertEquals("preview",result.get("state").getAsString(),result.toString());
        assertEquals(1,result.get("attempts").getAsInt());
        assertTrue(result.get("ticks").getAsInt()<40,result.toString());
        assertTrue(search.executionRoute().stream().anyMatch(e -> e.skill()==GrowEdge.Skill.ASCENDING));
        assertTrue(search.executionRoute().stream().filter(e -> e.skill()==GrowEdge.Skill.ASCENDING)
            .allMatch(e -> world.support(e.to().down())));
    }
    @Test void offdirectionDetourStaysEligibleAndReceivesWorkWithinTheSearchBudget() throws Exception {
        var start=ConceptGrowSearchTest.START;
        var world=new ConceptGrowSearchTest.World(); world.corridor=new java.util.HashSet<>();
        for(int z=0;z>=-28;z--) world.open(0,z);
        world.open(6,0);
        var search=new ConceptGrowSearch(world,start,start.east(6),42);
        var journal=search.recordTo(logs,"detour-test","blocked");
        var result=ConceptGrowSearchTest.finish(search);
        search.closeReplay(); assertTrue(journal.awaitWrites());
        assertFalse(result.get("found").getAsBoolean());

        var rows=events(journal.path());
        var costly=rows.stream().filter(r -> event(r,"route_retained"))
            .map(r -> r.getAsJsonObject("data")).filter(d -> d.get("dislike").getAsDouble()>12.5)
            .map(d -> d.get("id").getAsLong()).collect(java.util.stream.Collectors.toSet());
        var proposals=rows.stream().filter(r -> event(r,"proposal_started"))
            .map(r -> r.getAsJsonObject("data")).toList();
        assertTrue(proposals.stream().anyMatch(d -> costly.contains(d.get("parent").getAsLong())));
        assertFalse(rows.stream().anyMatch(r -> event(r,"route_pruned") || event(r,"route_discarded")));
        double last=0;
        for(var proposal:proposals) {
            double finish=proposal.get("virtual_finish").getAsDouble();
            assertTrue(finish>=last);
            last=finish;
        }
        double cheap=proposals.getFirst().get("expansion_cost").getAsDouble();
        assertTrue(proposals.stream().filter(d -> costly.contains(d.get("parent").getAsLong()))
            .allMatch(d -> d.get("expansion_cost").getAsDouble()>cheap));
    }
    @Test void standaloneDiffusionCannotSelectAnUnwiredStairSkill() throws Exception {
        var start=ConceptGrowSearchTest.START; var goal=start.add(2,2,0);
        var world=new ConceptGrowSearchTest.World();
        for(int y=0;y<3;y++) world.blocks.put(start.east().up(y),"stone");
        world.blocks.put(goal.down(),"stone");
        world.blocks.put(goal,"air"); world.blocks.put(goal.up(),"air");
        var search=new ConceptGrowSearch(world,start,goal,42);
        var journal=search.recordTo(logs,"capability-test","capabilities");
        var result=ConceptGrowSearchTest.finish(search); search.closeReplay(); assertTrue(journal.awaitWrites());
        var records=Files.readString(journal.path());
        assertTrue(records.contains("CONCEPT_MOTOR_NOT_WIRED:DIG_STAIR_UP"),records);
        if(result.get("found").getAsBoolean())
            assertTrue(search.executionRoute().stream().allMatch(e -> MotorAssociations.unavailable(e,Set.of()).isEmpty()));
    }
    private static List<JsonObject> events(Path path) throws java.io.IOException {
        return Files.readAllLines(path).stream().map(line -> JsonParser.parseString(line).getAsJsonObject()).toList();
    }
    private static boolean event(JsonObject row,String event) {
        return row.get("event").getAsString().equals(event);
    }
    @Test void hypotheticalRestorationCostsArePhysicalWorkAndDoNotStackConceptCosts() {
        var start=ConceptGrowSearchTest.START; var goal=start.east(3); var block=start.east();
        var world=new ConceptGrowSearchTest.World() {
            @Override public double restorationCost(BlockPos p) { return p.equals(block) ? 2 : 0; }
        };
        world.blocks.put(block,"stone");
        var a=new com.wavy.andynative.conceptpath.ConceptNodeGenerator.Node(com.wavy.andynative.conceptpath.ConceptProbe.at(world,start),0,"start");
        var b=new com.wavy.andynative.conceptpath.ConceptNodeGenerator.Node(com.wavy.andynative.conceptpath.ConceptProbe.at(world,goal),0,"goal");
        var edge=GrowEdgeGenerator.connect(world,a,b).getFirst();
        var score=RouteConcepts.evaluate(edge,null,goal,world,Set.of());
        var again=RouteConcepts.evaluate(edge,null,goal,world,Set.of(block));
        assertEquals(world.breakCost(block)+2,score.work()-again.work(),1e-9);
        assertEquals(score.dislike(),score.json().getAsJsonObject("concepts").asMap().values().stream()
            .mapToDouble(v -> v.getAsJsonObject().get("charged_cost").getAsDouble()).sum(),1e-9);
    }
    @Test void constructionRequirementsPriceClearanceWhileResourceTargetsKeepTheirOriginalContract() {
        var source=new ConceptGrowSearchTest.World(); var p=ConceptGrowSearchTest.START.east(); source.blocks.put(p,"dirt");
        var ledger=new com.wavy.andynative.planner.ConstructionRequirements();
        var action=new JsonObject(); action.addProperty("id","scaffold"); action.addProperty("type","place_block");
        var fields=new JsonObject(); fields.add("result_coord",com.wavy.andynative.conceptpath.ConceptPlan.coord(p)); action.add("fields",fields);
        var program=new com.google.gson.JsonArray(); program.add(action);
        java.util.function.Function<BlockPos,com.wavy.andynative.planner.ConstructionRequirements.Cell> read=
            q -> new com.wavy.andynative.planner.ConstructionRequirements.Cell(source.material(q),source.support(q),source.passable(q));
        ledger.initialize(program,read);
        var world=ConceptApproachQueries.withRequirements(source,Set.of(p.east()),ledger);
        assertTrue(Double.isFinite(world.breakCost(p))); assertEquals(0,world.restorationCost(p));
        ledger.completed(action,read);
        assertTrue(Double.isFinite(world.breakCost(p))); assertEquals(1,world.restorationCost(p));
        assertEquals(1,world.predictedRepairs(Set.of(p)).size());
        assertFalse(Double.isFinite(world.breakCost(p.east())));
    }
}
