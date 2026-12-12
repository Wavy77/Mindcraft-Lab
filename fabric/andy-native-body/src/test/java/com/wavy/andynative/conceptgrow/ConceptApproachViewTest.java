package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.concurrent.atomic.AtomicLong;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class ConceptApproachViewTest {
    private static final String DIMENSION = "minecraft:overworld";
    private static final BlockPos START = new BlockPos(0, 63, 0), GOAL = START.add(12, 0, 7);

    @Test void publishesTheActualSelectedSearchWithoutAdvancingIt() {
        var frames = new ArrayList<JsonObject>();
        var view = new ConceptApproachView(frames::add);
        view.configure("collection", "iron_ore");
        var search = ConceptGrowSearch.forApproach(new ConceptGrowSearchTest.World(), START, GOAL, 42);
        var before = ConceptGrowSearchTest.finish(search);
        var route = search.executionRoute();
        view.query(new ConceptApproachQueries.Preview(search, GOAL, "found", "concept_route_found", DIMENSION));
        var frame = frames.getFirst();
        assertEquals(before.get("nodes"), frame.get("nodes"));
        assertEquals(before.get("steps"), frame.get("steps"));
        assertEquals(before.get("display_cost"), frame.get("display_cost"));
        assertEquals(before, search.snapshot("test", DIMENSION));
        assertEquals(route, search.executionRoute());
        assertEquals("iron_ore", frame.get("resource").getAsString());
        assertEquals("selected", frame.get("state").getAsString());
        assertEquals(GOAL.getZ(), frame.getAsJsonObject("goal").get("z").getAsInt());
        assertEquals(ConceptApproachView.CHANNEL, frame.getAsJsonObject("graph").get("channel").getAsString());
        assertEquals("conceptgrow", before.getAsJsonObject("graph").get("channel").getAsString());
    }

    @Test void limitsPendingFramesButPublishesNewQueriesAndTerminalStatesImmediately() {
        var frames = new ArrayList<JsonObject>(); var clock = new AtomicLong();
        var view = new ConceptApproachView(frames::add, clock::get);
        view.configure("collection", "water");
        var search = ConceptGrowSearch.forApproach(new ConceptGrowSearchTest.World(), START, GOAL, 42);
        var pending = new ConceptApproachQueries.Preview(search, GOAL, "pending", "pending", DIMENSION);
        view.query(pending); view.query(pending); assertEquals(1, frames.size());
        clock.set(200_000_000L); view.query(pending); assertEquals(2, frames.size());
        var other = ConceptGrowSearch.forApproach(new ConceptGrowSearchTest.World(), START, GOAL.east(), 43);
        view.query(new ConceptApproachQueries.Preview(other, GOAL.east(), "pending", "pending", DIMENSION));
        assertEquals(3, frames.size());
        var fallback = new ConceptApproachQueries.Preview(other, GOAL.east(), "voxel_fallback", "unsupported", DIMENSION);
        view.query(fallback); view.query(fallback); assertEquals(4, frames.size());
        assertTrue(frames.getLast().getAsJsonObject("graph").get("clear").getAsBoolean());
        assertEquals("voxel_fallback", frames.getLast().get("state").getAsString());
    }

    @Test void executionAndResetClearOnlyTheApproachLayer() {
        var frames = new ArrayList<JsonObject>(); var view = new ConceptApproachView(frames::add);
        view.configure("collection", "gravel");
        var search = ConceptGrowSearch.forApproach(new ConceptGrowSearchTest.World(), START, GOAL, 42);
        var snapshot = ConceptGrowSearchTest.finish(search);
        view.execution(snapshot, "running", "run");
        assertFalse(frames.getLast().getAsJsonObject("graph").has("clear"));
        view.execution(search.snapshot("test", DIMENSION), "voxel_fallback", "stalled");
        assertTrue(frames.getLast().getAsJsonObject("graph").get("clear").getAsBoolean());
        view.clear("collection_finished"); view.clear("again"); assertEquals(3, frames.size());
        var clear = frames.getLast();
        assertEquals("cleared", clear.get("state").getAsString());
        assertEquals(DIMENSION, clear.get("dimension").getAsString());
        assertEquals(ConceptApproachView.CHANNEL, clear.getAsJsonObject("graph").get("channel").getAsString());
    }
}
