package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.conceptpath.ConceptProbe;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class RouteConceptsTest {
    private GrowEdge edge(GrowEdge.Skill skill,BlockPos a,BlockPos b,Set<BlockPos> breaks) {
        return new GrowEdge(skill,a,b,breaks,Set.of(),List.of(
            new ConceptProbe.Sample(a,1,0,1),new ConceptProbe.Sample(b,1,0,1)),0,0,0);
    }
    @Test void offdirectionIsHighAndCannotBeAvoidedBySplittingAStraightSegment() {
        BlockPos a=new BlockPos(0,63,0), b=a.west(4), mid=a.west(2), goal=a.east(10);
        assertEquals(4,RouteConcepts.awayDistance(a,b,goal),1e-9);
        assertEquals(RouteConcepts.awayDistance(a,b,goal),RouteConcepts.awayDistance(a,mid,goal)+RouteConcepts.awayDistance(mid,b,goal),1e-9);
        assertEquals(0,RouteConcepts.awayDistance(a,a.east(4),goal));
        var score=RouteConcepts.evaluate(edge(GrowEdge.Skill.RUN,a,b,Set.of()),null,goal,new ConceptGrowSearchTest.World(),Set.of());
        assertEquals(96,score.concepts().get("OFFDIRECTION").cost()); assertTrue(score.total()>score.work());
    }
    @Test void switchingCountsMotorsRatherThanNodesAndComplexDiggingHasOnePreference() {
        BlockPos a=new BlockPos(0,63,0), b=a.east(4), c=b.south(4);
        var first=edge(GrowEdge.Skill.DIG_SIDE,a,b,Set.of(b));
        var straight=edge(GrowEdge.Skill.DIG_SIDE,b,b.east(4),Set.of(b.east(4)));
        var turn=edge(GrowEdge.Skill.DIG_SIDE,b,c,Set.of(c)); var world=new ConceptGrowSearchTest.World();
        var regular=RouteConcepts.evaluate(straight,first,c,world,Set.of());
        assertEquals(0,regular.concepts().get("SWITCHMOTOR").cost()); assertEquals(0,regular.concepts().get("TUNNELING").activation());
        var complex=RouteConcepts.evaluate(turn,first,c,world,Set.of());
        assertEquals(1,complex.concepts().get("TUNNELING").activation()); assertEquals(1,complex.concepts().get("DIGSIDE").activation());
        assertEquals("TUNNELING",complex.dominant());
        assertEquals(20,complex.dislike(),1e-9);
        var continued=edge(GrowEdge.Skill.DIG_SIDE,c,c.south(4),Set.of(c.south(4)));
        var stillTunnel=RouteConcepts.evaluate(continued,turn,complex,c.south(4),world,Set.of());
        assertEquals(1,stillTunnel.concepts().get("TUNNELING").activation());
        assertEquals(1,stillTunnel.concepts().get("DIGSIDE").activation());
        assertEquals(20,stillTunnel.dislike(),1e-9);
        var down=edge(GrowEdge.Skill.DIG_DOWN,b,b.down(4),Set.of(b.down()));
        assertEquals(1.5,RouteConcepts.evaluate(down,first,b.down(4),world,Set.of()).concepts().get("SWITCHMOTOR").cost());
    }
    @Test void cheapDescentStillIncludesPhysicalExcavationWork() {
        BlockPos a=new BlockPos(0,63,0), b=a.down(4);
        var score=RouteConcepts.evaluate(edge(GrowEdge.Skill.DIG_DOWN,a,b,Set.of(a.down(),a.down(2))),null,b,new ConceptGrowSearchTest.World(),Set.of());
        assertEquals(1,score.concepts().get("DIGDOWN").activation()); assertEquals(.4,score.concepts().get("DIGDOWN").cost(),1e-9);
        assertTrue(score.work()>6); assertEquals(0,score.concepts().get("OFFDIRECTION").cost());
    }
}
