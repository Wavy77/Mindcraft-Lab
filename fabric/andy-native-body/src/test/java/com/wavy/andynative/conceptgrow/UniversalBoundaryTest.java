package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptNodeGenerator;
import com.wavy.andynative.conceptpath.ConceptProbe;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class UniversalBoundaryTest {
    private Map<String,RouteConcepts.Value> values(double activation) {
        return Map.of("FUTURE_CONCEPT",new RouteConcepts.Value(activation,0,"no charged cost"));
    }
    @Test void arbitraryChannelsHaveHysteresisAndCumulativeSignificanceWithoutCostFiltering() {
        var rule=new NodeBoundaryRule();
        assertTrue(rule.observe("run",values(0)).isEmpty());
        assertEquals(List.of("concept activated: FUTURE_CONCEPT"),rule.observe("run",values(.21)));
        assertTrue(rule.observe("run",values(.19)).isEmpty());
        assertTrue(rule.observe("run",values(.30)).isEmpty());
        assertTrue(rule.observe("run",values(.40)).isEmpty());
        assertEquals(List.of("concept update: FUTURE_CONCEPT"),rule.observe("run",values(.55)));
        assertEquals(List.of("concept deactivated: FUTURE_CONCEPT"),rule.observe("run",values(.09)));
        assertTrue(rule.observe("run",values(.11)).isEmpty());
    }
    @Test void anyMotorChangeGeneratesBoundaryEvenWhenConceptsAreConstant() {
        var rule=new NodeBoundaryRule(); rule.observe("futureMotorA",values(.5));
        assertEquals(List.of("motor intent: futureMotorA -> futureMotorB"),rule.observe("futureMotorB",values(.5)));
        assertTrue(rule.observe("futureMotorB",values(.5)).isEmpty());
    }
    @Test void disappearingChannelsGenerateAnOffBoundary() {
        var rule=new NodeBoundaryRule(); rule.observe("run",values(1));
        assertEquals(List.of("concept deactivated: FUTURE_CONCEPT"),rule.observe("run",Map.of()));
    }
    @Test void registeredConceptBindsMotorWithoutMotorSpecificTerrainRules() {
        var model=ConceptModel.defaults().with(new ConceptModel.Definition("FUTURE_ASCENT",
            c -> new RouteConcepts.Value(1,0,"custom association"),GrowEdge.Skill.ASCENDING));
        var world=new DirectionalTravelTest.PerceptionOnly();
        var raw=DirectionalTravelTest.travel(world,DirectionalTravelTest.START,DirectionalTravelTest.START.east(12));
        var context=RouteConcepts.context(raw,null,null,raw.to());
        assertEquals(GrowEdge.Skill.ASCENDING,model.motor(context,model.evaluate(context)));
        assertNotEquals("FUTURE_ASCENT",RouteConcepts.evaluate(raw,null,null,raw.to(),world,Set.of(),model).dominant());
    }
    @Test void futureConceptSplitsAndSurvivesCompactionInRealSearchWithoutChangingNodeEngine() {
        var model=ConceptModel.defaults().with(new ConceptModel.Definition("FUTURE_CONTEXT",
            c -> new RouteConcepts.Value(c.edge().from().getX()>=12 ? 1 : 0,0,"registered context"),null));
        var world=new ConceptGrowSearchTest.World();
        var result=ConceptGrowSearchTest.finish(new ConceptGrowSearch(world,ConceptGrowSearchTest.START,
            ConceptGrowSearchTest.START.east(24),42,model));
        assertEquals("preview",result.get("state").getAsString(),result.toString());
        assertTrue(result.getAsJsonArray("nodes").asList().stream().anyMatch(v ->
            v.getAsJsonObject().get("reason").getAsString().contains("FUTURE_CONTEXT")),result.toString());
        var decision=result.getAsJsonArray("nodes").asList().stream().map(v -> v.getAsJsonObject())
            .filter(v -> v.get("reason").getAsString().contains("FUTURE_CONTEXT")).findFirst().orElseThrow();
        assertTrue(result.getAsJsonObject("graph").getAsJsonArray("nodes").asList().stream().anyMatch(v ->
            v.getAsJsonObject().get("id").getAsLong()==decision.get("id").getAsLong()));
        assertTrue(result.getAsJsonArray("steps").asList().stream().allMatch(v ->
            v.getAsJsonObject().getAsJsonObject("concepts").getAsJsonObject("FUTURE_CONTEXT").get("charged_cost").getAsDouble()==0));
    }
    @Test void everyBuiltInConceptUsesTheSameRuleIncludingNonDominantOnes() {
        for(String name:ConceptModel.defaults().evaluate(RouteConcepts.context(
            DirectionalTravelTest.travel(new DirectionalTravelTest.PerceptionOnly(),DirectionalTravelTest.START,
                DirectionalTravelTest.START.east(8)),null,null,DirectionalTravelTest.START.east(8))).keySet()) {
            var rule=new NodeBoundaryRule(); rule.observe("run",Map.of(name,new RouteConcepts.Value(0,0,"")));
            assertEquals(List.of("concept activated: "+name),rule.observe("run",Map.of(name,new RouteConcepts.Value(.8,0,""))),name);
        }
    }
    @Test void observedSevenUpEightDownValleyProducesRunThenAscendingAtItsLowPoint() {
        var world=new ConceptGrowSearchTest.World() {
            public boolean known(BlockPos p) { return true; }
            public BlockPos surface(int x,int z) {
                int[] xs={1057,1060,1063,1066,1069,1071,1074,1077,1080};
                int[] ys={88,86,83,80,80,82,85,86,87};
                int height=88;
                for(int i=0;i<xs.length;i++) if(x>=xs[i]) height=ys[i];
                return new BlockPos(x,height,z);
            }
            public JsonObject features(BlockPos p) {
                JsonObject f=new JsonObject(); f.addProperty("coverage",1); f.addProperty("sky",1);
                f.addProperty("neighbor_sky",1); f.addProperty("terrain",1); return f;
            }
            public boolean passable(BlockPos p) { throw new AssertionError("no travel clearance checks"); }
            public boolean support(BlockPos p) { throw new AssertionError("no travel floor checks"); }
        };
        var start=new BlockPos(1057,88,952); var goal=new BlockPos(1080,87,968);
        var a=new ConceptNodeGenerator.Node(ConceptProbe.at(world,start),0,"source");
        var b=new ConceptNodeGenerator.Node(ConceptProbe.at(world,goal),0,"goal");
        var raw=GrowEdgeGenerator.connect(world,a,b).getFirst();
        assertEquals(7,raw.rise()); assertEquals(8,raw.descent());
        var phases=ConceptTrace.plan(raw,null,null,goal,world,Set.of(),ConceptModel.defaults());
        assertEquals(GrowEdge.Skill.RUN,phases.getFirst().edge().skill());
        var ascent=phases.stream().filter(p -> p.edge().skill()==GrowEdge.Skill.ASCENDING).findFirst().orElseThrow();
        assertEquals(80,ascent.edge().from().getY());
        assertTrue(ascent.startTriggers().stream().anyMatch(s -> s.contains("motor intent")));
        assertTrue(phases.stream().flatMap(p -> p.updates().stream()).anyMatch(u -> u.changes().stream().anyMatch(s -> s.contains("DOWNHILL"))));
        assertEquals(goal,phases.getLast().edge().to());
        for(var phase:phases) assertEquals(phase.score().dislike(),phase.score().json().getAsJsonObject("concepts").asMap().values().stream()
            .mapToDouble(v -> v.getAsJsonObject().get("charged_cost").getAsDouble()).sum(),1e-9);
    }
}
