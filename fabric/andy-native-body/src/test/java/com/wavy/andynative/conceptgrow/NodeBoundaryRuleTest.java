package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptNodeGenerator;
import com.wavy.andynative.conceptpath.ConceptProbe;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class NodeBoundaryRuleTest {
    @Test void splitsAtTurnsAndMotorSwitchesAcrossProposals() {
        var world = new DirectionalTravelTest.PerceptionOnly();
        var start = DirectionalTravelTest.START;
        var east = DirectionalTravelTest.travel(world, start, start.east(4));
        var fartherEast = DirectionalTravelTest.travel(world, east.to(), east.to().east(2));
        var south = DirectionalTravelTest.travel(world, fartherEast.to(), fartherEast.to().south(5));
        var rule = new NodeBoundaryRule();
        assertTrue(rule.observe(east).isEmpty());
        assertTrue(rule.observe(fartherEast).isEmpty());
        assertEquals(List.of("motor intent: RUN@1,0 -> RUN@0,1"), rule.observe(south));
        assertEquals(List.of("motor intent: RUN@0,1 -> ASCENDING@0,1"),
            rule.observe(south.withSkill(GrowEdge.Skill.ASCENDING)));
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
    @Test void conceptChangesStayInTheTraceWithoutCreatingRouteNodes() {
        var model=ConceptModel.defaults().with(new ConceptModel.Definition("FUTURE_CONTEXT",
            c -> new RouteConcepts.Value(c.edge().from().getX()>=12 ? 1 : 0,0,"registered context"),null));
        var world=new ConceptGrowSearchTest.World();
        var result=ConceptGrowSearchTest.finish(new ConceptGrowSearch(world,ConceptGrowSearchTest.START,
            ConceptGrowSearchTest.START.east(24),42,model));
        assertEquals("preview",result.get("state").getAsString(),result.toString());
        assertEquals(2, result.getAsJsonArray("nodes").size());
        assertEquals(2, result.getAsJsonObject("graph").getAsJsonArray("nodes").size());
        var steps = result.getAsJsonArray("steps");
        assertEquals(1, steps.size());
        var activations = steps.get(0).getAsJsonObject().getAsJsonArray("concept_updates").asList().stream()
            .map(v -> v.getAsJsonObject().getAsJsonObject("assessment").getAsJsonObject("concepts"))
            .map(v -> v.getAsJsonObject("FUTURE_CONTEXT").get("activation").getAsDouble()).toList();
        assertTrue(activations.containsAll(List.of(0.0, 1.0)));
    }
    @Test void switchMotorPulseDoesNotSplitStraightSideDig() {
        var world = new ConceptGrowSearchTest.World();
        var turn = ConceptGrowSearchTest.START.down();
        var downStart = ConceptProbe.at(world, turn.up());
        var downEnd = ConceptProbe.at(world, turn);
        var down = new GrowEdge(GrowEdge.Skill.DIG_DOWN, turn.up(), turn, Set.of(turn), Set.of(),
            List.of(downStart, downEnd), 0, 0, 0);
        var goal = turn.east(3);
        var east = new GrowEdge(GrowEdge.Skill.DIG_SIDE, turn, goal, Set.of(turn.east(), turn.east(2), goal), Set.of(),
            List.of(downEnd, ConceptProbe.at(world, turn.east()), ConceptProbe.at(world, turn.east(2)),
                ConceptProbe.at(world, goal)), 0, 0, 0);
        var phases = ConceptTrace.plan(east, down, RouteConcepts.evaluate(down, null, goal, world, Set.of()),
            goal, world, Set.of(turn), ConceptModel.defaults());
        assertEquals(1, phases.size());
        var phase = phases.getFirst();
        assertEquals(goal, phase.edge().to());
        assertEquals(List.of("motor intent: DIG_DOWN -> DIG_SIDE@1,0"), phase.startTriggers());
        assertEquals(List.of(1.0, 0.0, 0.0), phase.updates().stream()
            .map(update -> update.score().concepts().get("SWITCHMOTOR").activation()).toList());
    }
    @Test void observedSevenUpEightDownValleyProducesRunThenAscendingAtItsLowPoint() {
        var world=new ConceptGrowSearchTest.World() {
            public boolean known(BlockPos p) { return true; }
            public BlockPos surface(int x,int z) {
                int[] xs={1057,1060,1063,1066,1069,1071,1074,1077,1080};
                int[] ys={88,86,83,80,80,82,85,86,87};
                int height=88;
                for(int i=0;i<xs.length;i++) if(x>=xs[i]) height=ys[i];
                for(int i=1;i<xs.length;i++) if(x>=xs[i-1] && x<xs[i])
                    height=(int)Math.round(ys[i-1]+(ys[i]-ys[i-1])*(x-xs[i-1])/(double)(xs[i]-xs[i-1]));
                return new BlockPos(x,height,z);
            }
            public JsonObject features(BlockPos p) {
                JsonObject f=new JsonObject(); f.addProperty("coverage",1); f.addProperty("sky",1);
                f.addProperty("neighbor_sky",1); f.addProperty("terrain",1); return f;
            }
            public boolean passable(BlockPos p) { return p.getY() >= surface(p.getX(),p.getZ()).getY(); }
            public boolean support(BlockPos p) { return p.getY() < surface(p.getX(),p.getZ()).getY(); }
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
        assertTrue(phases.stream().flatMap(p -> p.updates().stream())
            .anyMatch(u -> u.score().concepts().get("DOWNHILL").activation()>0));
        assertEquals(goal,phases.getLast().edge().to());
        for(var phase:phases) assertEquals(phase.score().dislike(),phase.score().json().getAsJsonObject("concepts").asMap().values().stream()
            .mapToDouble(v -> v.getAsJsonObject().get("charged_cost").getAsDouble()).sum(),1e-9);
    }
}
