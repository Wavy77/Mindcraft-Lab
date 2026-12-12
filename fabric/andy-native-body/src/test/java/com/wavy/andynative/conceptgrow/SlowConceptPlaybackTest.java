package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class SlowConceptPlaybackTest {
    @Test void observationDoesNotChangeSeededSearchAndReportsTheRealAscendingInterval() {
        var world=new ConceptGrowSearchTest.World() {
            @Override public BlockPos surface(int x,int z) { return new BlockPos(x,x>=2 && x<=3 ? 64 : 63,z); }
        };
        var start=ConceptGrowSearchTest.START; var goal=start.east(4);
        var plain=new ConceptGrowSearch(world,start,goal,42); var observed=new ConceptGrowSearch(world,start,goal,42);
        var events=new ArrayList<JsonObject>(); observed.observeExploration(events::add);
        var expected=ConceptGrowSearchTest.finish(plain); var actual=ConceptGrowSearchTest.finish(observed);
        assertEquals(expected,actual,"view observation must not alter search decisions, route nodes or costs");
        var ascent=events.stream().filter(e -> e.get("event").getAsString().equals("concept_observed")
            && e.get("motor").getAsString().equals("ASCENDING")).findFirst().orElseThrow();
        assertEquals(1,ascent.getAsJsonObject("from").get("x").getAsInt());
        assertTrue(ascent.getAsJsonObject("assessment").getAsJsonObject("concepts").getAsJsonObject("GOINGUP").get("activation").getAsDouble()>0);
        assertEquals("[\"W\",\"SPRINT\",\"JUMP\"]",ascent.get("held").toString());
        assertFalse(ascent.get("executed").getAsBoolean());
    }
    @Test void displayClockPresentsOrderedObservationsAndCannotRevealTheFutureRouteEarly() throws Exception {
        var start=ConceptGrowSearchTest.START; var goal=start.east(4);
        var search=new ConceptGrowSearch(new ConceptGrowSearchTest.World(),start,goal,42);
        var before=search.snapshot("preview","minecraft:overworld");
        var playback=new SlowConceptPlayback(); playback.beforeAdvance(before); search.observeExploration(playback::observe);
        search.advance(Long.MAX_VALUE);
        assertTrue(playback.pending());
        var first=playback.next(0);
        assertEquals("slowconcept",first.get("display_mode").getAsString());
        assertEquals(before.get("found"),first.get("found"),"winner remains hidden until its real observations are presented");
        assertEquals(1,first.getAsJsonObject("exploration").get("display_sequence").getAsLong());
        assertFalse(playback.ready(SlowConceptPlayback.INTERVAL_NANOS-1));
        assertThrows(IllegalStateException.class,()->playback.next(1));
        assertTrue(playback.ready(SlowConceptPlayback.INTERVAL_NANOS));
        var second=playback.next(SlowConceptPlayback.INTERVAL_NANOS);
        assertEquals(2,second.getAsJsonObject("exploration").get("display_sequence").getAsLong());
        assertTrue(first.getAsJsonObject("graph").getAsJsonArray("nodes").size()>before.getAsJsonObject("graph").getAsJsonArray("nodes").size());
        assertEquals(2,before.getAsJsonObject("graph").getAsJsonArray("nodes").size(),"display overlays must not mutate the search snapshot");
        var graphs=new ArrayList<String>(); graphs.add(first.get("graph").toString()); graphs.add(second.get("graph").toString());
        long clock=SlowConceptPlayback.INTERVAL_NANOS;
        while(playback.pending()) graphs.add(playback.next(clock+=SlowConceptPlayback.INTERVAL_NANOS).get("graph").toString());
        java.nio.file.Files.write(java.nio.file.Path.of("build","slowconcept-graph-fixtures.jsonl"),graphs);
        playback.clear(); assertFalse(playback.pending());
    }
}
