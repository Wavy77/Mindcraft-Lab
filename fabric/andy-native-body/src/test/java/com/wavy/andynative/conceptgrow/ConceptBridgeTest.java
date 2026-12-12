package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.*;
import java.util.*;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class ConceptBridgeTest {
    private static final BlockPos START=new BlockPos(0,64,0);
    static final class World implements ConceptWorld {
        Set<BlockPos> solid=new HashSet<>(Set.of(START.down()));
        Set<BlockPos> forbidden=new HashSet<>();
        public boolean known(BlockPos p) { return true; }
        public boolean passable(BlockPos p) { return !solid.contains(p); }
        public boolean support(BlockPos p) { return solid.contains(p); }
        public boolean dry(BlockPos p) { return true; }
        public boolean placeable(BlockPos p) { return passable(p) && !forbidden.contains(p); }
        public double breakCost(BlockPos p) { return solid.contains(p) ? Double.POSITIVE_INFINITY : 0; }
        public BlockPos surface(int x,int z) { return new BlockPos(x,64,z); }
        public JsonObject features(BlockPos p) {
            var f=new JsonObject(); for(String key:List.of("sky","neighbor_sky","terrain","coverage")) f.addProperty(key,1); return f;
        }
    }
    private static List<GrowEdge> connect(World w,BlockPos to) {
        return GrowEdgeGenerator.connect(w,new ConceptNodeGenerator.Node(ConceptProbe.at(w,START),0,"start"),
            new ConceptNodeGenerator.Node(ConceptProbe.at(w,to),0,"end"));
    }
    @Test void gapSelectsBridgeAndChargesMissingSupports() {
        var w=new World(); var goal=START.east(3); w.solid.add(goal.down());
        var edge=connect(w,goal).getFirst();
        assertEquals(GrowEdge.Skill.BRIDGE,edge.skill()); assertEquals(2,edge.requiredSupports().size());
        var score=RouteConcepts.evaluate(edge,null,goal,w,Set.of());
        assertEquals(1,score.concepts().get("BRIDGE").activation());
        assertEquals(1,score.concepts().get("BRIDGE").cost()); assertEquals(1.45,score.total(),1e-9);
        assertEquals("",ConceptApproachTrial.unsupported(edge,Set.of()));
        assertFalse(ConceptApproachTrial.unsupported(edge,edge.requiredSupports()).isEmpty());
        assertEquals(List.of("SNEAK","S","USE"),MotorAssociations.held(edge.skill()));
    }
    @Test void blockedOrProtectedGapNeverBecomesWalkOrBridge() {
        var w=new World(); var goal=START.east(3); w.forbidden.add(START.east().down());
        assertTrue(connect(w,goal).isEmpty());
        w.forbidden.clear();w.solid.add(START.east());
        assertTrue(connect(w,goal).isEmpty());
    }
    @Test void searchCanTurnAfterPlacingSupportWithoutVoxelFallback() {
        var w=new World(); var goal=START.add(3,0,3); w.solid.add(goal.down());
        var search=ConceptGrowSearch.forApproach(w,START,goal,7);
        for(int i=0;i<950 && search.running();i++) search.advance(Long.MAX_VALUE);
        assertEquals("preview",search.state());
        var route=search.executionRoute();
        assertTrue(route.stream().anyMatch(e->e.skill()==GrowEdge.Skill.BRIDGE));
        assertTrue(route.stream().allMatch(e->ConceptApproachTrial.unsupported(e,Set.of()).isEmpty()));
        assertEquals(2,w.solid.size(),"preview never places real blocks");
    }
}
