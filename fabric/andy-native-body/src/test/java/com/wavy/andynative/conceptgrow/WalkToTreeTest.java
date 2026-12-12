package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import java.util.HashSet;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;

final class WalkToTreeTest {
    static final BlockPos START=ConceptGrowSearchTest.START;
    static class Trees extends ConceptGrowSearchTest.World {
        boolean present=true; boolean sparseCoverage=false;
        public JsonObject features(BlockPos p) {
            var f=super.features(p);
            boolean near=present && Math.abs(p.getX())>=3 && Math.abs(p.getX())<=24 && Math.abs(p.getZ())<=24;
            f.addProperty("log",near ? .65 : 0);f.addProperty("leaves",near ? .65 : 0);
            f.addProperty("tree_coverage",sparseCoverage ? .2 : 1);return f;
        }
    }
    @Test void destinationStartsAbsentAndIsChosenFromReachedHighActivationDiffusers() {
        var world=new Trees();var search=ConceptGrowSearch.walkToTree(world,START,42);
        assertNull(search.goal());assertFalse(search.snapshot("id","").has("goal"));
        var frame=ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state(),frame.toString());assertTrue(TreeConcept.qualifies(world.features(search.goal())));
        assertEquals(1,frame.get("tree_candidate_count").getAsInt());
        assertEquals(.487,frame.get("selected_tree_activation").getAsDouble(),1e-9);
        assertTrue(search.executionRoute().stream().allMatch(e->e.travel() && e.breaks().isEmpty() && e.requiredSupports().isEmpty()));
        assertEquals(search.goal(),search.executionRoute().getLast().to());
        assertTrue(frame.getAsJsonArray("concept_names").asList().stream().anyMatch(v->v.getAsString().equals("TREE")));
        assertFalse(frame.get("executed").getAsBoolean());assertFalse(frame.get("voxel_search_used").getAsBoolean());
    }
    @Test void firstUsableSelectionIsReproducibleAndDifferentSeedsMayExploreDifferentDirections() {
        var destinations=new HashSet<BlockPos>();
        for(int seed=0;seed<8;seed++) {
            var a=ConceptGrowSearch.walkToTree(new Trees(),START,seed);var b=ConceptGrowSearch.walkToTree(new Trees(),START,seed);
            var first=ConceptGrowSearchTest.finish(a);var second=ConceptGrowSearchTest.finish(b);
            assertEquals("preview",a.state());assertEquals(first,second);destinations.add(a.goal());
        }
        assertTrue(destinations.size()>1);
    }
    @Test void noTreesAndUnknownTreeEvidenceCannotProduceASelectedDestination() {
        for(boolean sparse:new boolean[]{false,true}) {
            var world=new Trees();if(sparse)world.sparseCoverage=true;else world.present=false;
            var search=ConceptGrowSearch.walkToTree(world,START,3);var frame=ConceptGrowSearchTest.finish(search);
            assertFalse(search.running());assertNull(search.goal());assertFalse(frame.get("found").getAsBoolean());
            assertThrows(IllegalStateException.class,search::executionRoute);
            assertTrue(frame.get("ticks").getAsInt()<=ConceptGrowSearch.MAX_TICKS);
        }
    }
    @Test void namedConceptHandoffDoesNotRescanTheWorldOrEnterVerification() {
        var world=new Trees();var search=ConceptGrowSearch.walkToTree(world,START,42);
        ConceptGrowSearchTest.finish(search);assertEquals("preview",search.state());
        world.present=false;search.prepareForExecution();ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state());assertDoesNotThrow(search::executionRoute);
    }
    @Test void aTreeBehindAnUnbreakableWallIsNotAReachableCandidate() {
        var world=new Trees();world.corridor=new HashSet<>();world.open(0,0);
        var search=ConceptGrowSearch.walkToTree(world,START,42);
        var frame=ConceptGrowSearchTest.finish(search);
        assertFalse(frame.get("found").getAsBoolean());assertNull(search.goal());assertTrue(world.blocks.isEmpty());
    }
    @Test void sourceTreeMayBeSelectedWithoutInventingAMovementEdge() {
        var world=new Trees(){public JsonObject features(BlockPos p){var f=super.features(p);f.addProperty("log",.65);f.addProperty("leaves",.65);return f;}};
        var search=ConceptGrowSearch.walkToTree(world,START,42);var frame=ConceptGrowSearchTest.finish(search);
        assertEquals("preview",search.state(),frame.toString());assertEquals(1,frame.get("tree_candidate_count").getAsInt());assertTrue(search.executionRoute().isEmpty());
    }
    @Test void realProbeAccountingAndShortTickSlicesStillDiscoverAReachableTree() {
        var world=new Trees(){ public int featureObservationCost(){return 768;} };
        var search=ConceptGrowSearch.walkToTree(world,START,42);
        for(int tick=0;tick<950 && search.running();tick++) search.advance(System.nanoTime()+4_000_000L);
        var frame=search.snapshot("id","");
        assertEquals("preview",search.state(),frame.toString());
        assertTrue(frame.get("observations").getAsInt()<=250_000);
    }
    @Test void treeSelectionAndConceptVectorsAreReplayableAndCancellationClosesTheJournal(@TempDir Path logs) throws Exception {
        var search=ConceptGrowSearch.walkToTree(new Trees(),START,42);
        var journal=search.recordTo(logs,"walktotree","tree-id");
        ConceptGrowSearchTest.finish(search);search.closeReplay();assertTrue(journal.awaitWrites());
        var rows=java.nio.file.Files.readAllLines(journal.path()).stream().map(line->com.google.gson.JsonParser.parseString(line).getAsJsonObject()).toList();
        assertFalse(rows.getFirst().getAsJsonObject("context").has("goal"));
        assertTrue(rows.stream().anyMatch(row->row.get("event").getAsString().equals("tree_destination_selected")));
        assertTrue(rows.stream().anyMatch(row->row.get("event").getAsString().equals("route_finalized")));
        assertTrue(rows.stream().filter(row->row.get("event").getAsString().equals("route_concept_update"))
            .anyMatch(row->row.getAsJsonObject("data").getAsJsonObject("assessment").getAsJsonObject("concepts").has("TREE")));
        var pending=ConceptGrowSearch.walkToTree(new Trees(),START,42);var cancelled=pending.recordTo(logs,"walktotree","cancel-id");
        pending.cancel("remote_cancel");pending.closeReplay();assertTrue(cancelled.awaitWrites());
        assertEquals("cancelled",pending.state());assertNull(pending.goal());assertFalse(pending.running());
    }
    @Test void unavailableBodyFailsWithTheCommandsCorrelationAndNoVoxelFallback(@TempDir Path logs) {
        var statuses=new java.util.ArrayList<JsonObject>();var original=new ConceptApproachTrialTest.Original();
        var task=new ConceptGrowNavigation(original,new com.wavy.andynative.control.MotorIntentBus(),logs,ignored->{},statuses::add);
        task.walkToTree(null,42,"tree-request");
        assertEquals("failed",task.status().get("state").getAsString());
        assertEquals("tree-request",statuses.getLast().get("request_id").getAsString());
        assertEquals("TREE",task.status().get("goal_concept").getAsString());
        assertFalse(task.status().get("legacy_execution_fallback").getAsBoolean());assertEquals(0,original.moves);
    }
}
