package com.wavy.andynative.hud;

import static org.junit.jupiter.api.Assertions.*;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class ConceptHudRankingTest {
    static ConceptHudState.Meter meter(String id,double value,boolean available,long expires,String group) {
        return new ConceptHudState.Meter(id,id,0xFFFFFFFF,value,1,available,expires,group);
    }
    static ConceptHudState state(ConceptHudState.Meter... meters) {return new ConceptHudState(List.of(meters),1,true);}
    @Test void ranksAcrossAllGroupsAndExcludesUnavailableExpiredAndNonfiniteValues() {
        var state=state(meter("OLD",1,true,99,"observed"),meter("UNAVAILABLE",1,false,200,"internal"),
            meter("NAN",Double.NaN,true,200,"observed"),meter("INF",Double.POSITIVE_INFINITY,true,200,"observed"),
            meter("TREE",.6,true,200,"observed"),meter("FEAR",.9,true,200,"internal"),
            meter("SURFACE",.8,true,200,"observed"),meter("RELIEF",.7,true,200,"internal"),meter("CAVE",.5,true,200,"observed"));
        var top=ConceptHudRanking.topFour(state,100);
        assertEquals(List.of("FEAR","SURFACE","RELIEF","TREE"),top.stream().map(ConceptHudState.Meter::id).toList());
        assertEquals("internal",top.getFirst().group());assertTrue(ConceptHudRanking.topFour(state,201).isEmpty());
    }
    @Test void fewerThanFourFreshRowsDoNotFillWithStaleDataAndZerosRemainValidObservations() {
        var top=ConceptHudRanking.topFour(state(meter("ZERO",0,true,100,"observed"),meter("STALE",1,true,99,"internal")),100);
        assertEquals(List.of("ZERO"),top.stream().map(ConceptHudState.Meter::id).toList());
        assertTrue(ConceptHudRanking.topFour(ConceptHudState.UNAVAILABLE,100).isEmpty());
    }
    @Test void equalActivationsUseStableIdsAndFreshUpdatesImmediatelyChangeMembership() {
        var a=meter("A",.5,true,200,"observed");var b=meter("B",.5,true,200,"internal");
        assertEquals(List.of(a,b),ConceptHudRanking.topFour(state(b,a),100));
        assertEquals(List.of(a,b),ConceptHudRanking.topFour(state(a,b),100));
        var many=new ArrayList<ConceptHudState.Meter>();for(int i=0;i<128;i++)many.add(meter("concept"+i,i/128.0,true,200,"observed"));
        var first=ConceptHudRanking.topFour(new ConceptHudState(many,1,true),100);assertEquals("concept127",first.getFirst().id());
        many.set(0,meter("concept0",1,true,200,"internal"));
        assertEquals("concept0",ConceptHudRanking.topFour(new ConceptHudState(many,2,true),100).getFirst().id());
        assertEquals(128,many.size());
    }
    @Test void rankSwapsSlideFromCurrentPositionAndInterruptedSwapsRemainContinuous() {
        var motion=new ConceptHudRanking();long start=1_000_000_000L;
        assertEquals(0,motion.slot("A",0,start));assertEquals(3,motion.slot("B",3,start));
        assertEquals(0,motion.slot("A",3,start+1));
        assertEquals(1.5,motion.slot("A",3,start+1+ConceptHudRanking.REORDER_NANOS/2),1e-9);
        long middle=start+1+ConceptHudRanking.REORDER_NANOS/2;
        assertEquals(1.5,motion.slot("A",0,middle),1e-9);
        assertEquals(0,motion.slot("A",0,middle+ConceptHudRanking.REORDER_NANOS));
        assertEquals(3,motion.slot("B",0,start+1));
        assertEquals(0,motion.slot("B",0,start+1+ConceptHudRanking.REORDER_NANOS));
        motion.retain(List.of());assertEquals(2,motion.slot("A",2,middle));
        motion.clear();assertEquals(0,motion.slot("A",0,middle));
    }
    @Test void topFourUsesOneRankedColumnWhileAllModeKeepsItsGroupColumns() {
        var meters=List.of(meter("FEAR",.9,true,200,"internal"),meter("TREE",.8,true,200,"observed"));
        var placement=ConceptHudLayout.fitTopFour(meters,400,180,70,65);
        assertEquals(1,placement.columns().size());assertEquals(meters,placement.columns().getFirst().meters());
        assertTrue(placement.top()*placement.scale()>=70);assertTrue(placement.bottom()*placement.scale()<=180);
        assertEquals(2,ConceptHudLayout.fit(meters,800,180,15,65).columns().size());
    }
}
