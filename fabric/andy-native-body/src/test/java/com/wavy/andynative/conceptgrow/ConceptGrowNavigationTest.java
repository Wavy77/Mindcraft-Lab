package com.wavy.andynative.conceptgrow;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class ConceptGrowNavigationTest {
    static final BlockPos START = new BlockPos(0, 63, 0), GOAL = START.add(12, 0, 7);
    @Test void numericGettoOwnsItsTaskIdentityAndUsesStrictFeetBlockArrival(@TempDir Path logs) {
        var original=new ConceptApproachTrialTest.Original();var statuses=new ArrayList<JsonObject>();
        var task=new ConceptGrowNavigation(original,new MotorIntentBus(),logs,ignored->{},statuses::add);
        task.startCoordinate(null,GOAL,42,"coordinate-id");
        assertEquals("getto",statuses.getLast().get("task").getAsString());
        assertEquals("coordinate-id",task.status().get("request_id").getAsString());
        assertEquals("feet_block",task.status().get("coordinate_contract").getAsString());
        assertTrue(task.status().get("route_nodes_displayed").getAsBoolean());
        var request=ConceptApproachTrial.coordinateRequest(GOAL);
        assertEquals(net.minecraft.util.math.Vec3d.ofBottomCenter(GOAL),request.point());
        assertTrue(request.radius()<.5,"arrival cannot stop in an adjacent feet block");
        assertTrue(request.allowDigging());assertTrue(request.allowPlacement());assertTrue(request.preserved().isEmpty());
        task.walkToTree(null,42,"tree-id");
        assertEquals(ConceptGrowNavigation.TASK,task.status().get("task").getAsString());
    }
    @Test void occupiedCoordinatesRemainFeetGoalsInsteadOfBecomingResourceStances() {
        for(String material:java.util.List.of("air","iron_ore","gravel")) {
            var world=new ConceptGrowSearchTest.World();var goal=START.east(4);world.blocks.put(goal,material);
            var search=ConceptApproachTrial.standaloneSearch(world,START,goal,42,null);
            var result=ConceptGrowSearchTest.finish(search);
            assertEquals("preview",search.state(),material+": "+result);
            assertEquals(goal,search.executionRoute().getLast().to());
            assertEquals(goal,search.goal());
            if(!material.equals("air"))assertTrue(search.executionRoute().stream().anyMatch(e->e.breaks().contains(goal)),
                "a resource occupying the destination is clearance, not an approach-only goal");
            assertEquals("goal",result.getAsJsonArray("nodes").get(result.getAsJsonArray("nodes").size()-1).getAsJsonObject().get("reason").getAsString());
        }
    }

    @Test void standaloneSearchUsesTheSameSeededAlgorithmAsPreviewRatherThanApproachShortcut() {
        var expected = ConceptGrowSearchTest.finish(new ConceptGrowSearch(new ConceptGrowSearchTest.World(), START, GOAL, 42));
        var direct = ConceptApproachTrial.standaloneSearch(new ConceptGrowSearchTest.World(), START, GOAL, 42, null);
        assertEquals(expected, ConceptGrowSearchTest.finish(direct));
    }
    @Test void existingPreviewHandoffKeepsItsActualSelectedMacroNodesAndEdges() {
        var world = new ConceptGrowSearchTest.World();
        var selected = new ConceptGrowSearch(world, START, GOAL, 42);
        var before = ConceptGrowSearchTest.finish(selected);
        var route = selected.executionRoute();
        ConceptGrowSession.requireExecutable(selected, true, START);
        selected.prepareForExecution();
        assertEquals("verifying", selected.state());
        var actual = ConceptApproachTrial.standaloneSearch(world, START, GOAL, 99, selected);
        assertSame(selected, actual);
        var after = ConceptGrowSearchTest.finish(actual);
        assertEquals(before.get("nodes"), after.get("nodes"));
        assertEquals(before.get("steps"), after.get("steps"));
        assertEquals(route, actual.executionRoute());
    }
    @Test void changedTerrainEvidenceRejectsAStalePreviewBeforeExecution() {
        var world = new ConceptGrowSearchTest.World();
        var selected = new ConceptGrowSearch(world, START, START.east(40), 42);
        ConceptGrowSearchTest.finish(selected);
        world.boundary = true;
        selected.prepareForExecution();
        var result = ConceptGrowSearchTest.finish(selected);
        assertEquals("terrain_changed", result.get("state").getAsString());
        assertThrows(IllegalStateException.class, selected::executionRoute);
    }
    @Test void previewExecutionRejectsMissingUnfinishedOrDisplacedPreviews() {
        assertThrows(IllegalStateException.class, () -> ConceptGrowSession.requireExecutable(null, true, START));
        var selected = new ConceptGrowSearch(new ConceptGrowSearchTest.World(), START, GOAL, 42);
        assertThrows(IllegalStateException.class, () -> ConceptGrowSession.requireExecutable(selected, true, START));
        ConceptGrowSearchTest.finish(selected);
        assertThrows(IllegalStateException.class, () -> ConceptGrowSession.requireExecutable(selected, false, START));
        assertThrows(IllegalStateException.class, () -> ConceptGrowSession.requireExecutable(selected, true, START.east()));
        assertThrows(IllegalStateException.class, () -> ConceptGrowSession.requireExecutable(selected, true, null));
        assertThrows(IllegalStateException.class, () -> ConceptApproachTrial.standaloneSearch(
            new ConceptGrowSearchTest.World(), START.east(), GOAL, 42, selected));
    }
    @Test void unavailableBodyReportsCorrelatedFailureAndNeverFallsBackToVoxel(@TempDir Path logs) throws Exception {
        var original = new ConceptApproachTrialTest.Original();
        var bus = new MotorIntentBus();
        var statuses = new ArrayList<JsonObject>();
        var task = new ConceptGrowNavigation(original, bus, logs, ignored -> {}, statuses::add);
        bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(true, false, false, false,
            false, false, false, false, false, -1, 0, 0), 1);
        task.start(null, GOAL, 42, "direct-command-id");
        assertEquals("failed", task.status().get("state").getAsString());
        assertEquals("CONCEPT_TRIAL_REQUIRES_OVERWORLD_BODY", task.status().get("reason").getAsString());
        assertEquals("direct-command-id", statuses.getLast().get("request_id").getAsString());
        assertEquals(ConceptGrowNavigation.TASK, statuses.getLast().get("task").getAsString());
        assertFalse(task.status().get("legacy_execution_fallback").getAsBoolean());
        assertEquals(0, original.moves);
        assertEquals(MotorSource.NEUTRAL, bus.drain(2).source());
        task.tick(null, 3); // terminal tasks must remain terminal
        assertEquals(1, statuses.size());
        Path journal;
        try (var files = Files.list(logs)) { journal = files.findFirst().orElseThrow(); }
        assertTrue(journal.getFileName().toString().contains("conceptgrow_navigation"));
        assertTrue(Files.readString(journal).contains("approach_finished"));
        assertFalse(Files.readString(journal).contains("motor_called"));
    }
}
