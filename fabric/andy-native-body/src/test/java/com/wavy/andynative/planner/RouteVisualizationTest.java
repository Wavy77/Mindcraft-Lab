package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class RouteVisualizationTest {
    private static VoxelRoutePlanner.RouteStep step(int x, int y, VoxelRoutePlanner.Move move, boolean edit) {
        BlockPos pos = new BlockPos(x, y, 0);
        return new VoxelRoutePlanner.RouteStep(pos, move, edit ? List.of(pos) : List.of(), List.of());
    }

    @Test void displaysFullSelectedRouteAndDimsOnlyAfterFirstTerrainEdit() {
        var steps = List.of(step(0, 64, VoxelRoutePlanner.Move.START, false),
            step(1, 64, VoxelRoutePlanner.Move.WALK, false),
            step(1, 63, VoxelRoutePlanner.Move.DIG_DOWN, true),
            step(2, 63, VoxelRoutePlanner.Move.WALK, false));
        var result = new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND, steps, 100, 8, "found");
        var graph = RouteVisualization.found(result, VoxelRoutePlanner.executablePrefix(steps).size());
        assertEquals(4, graph.getAsJsonArray("nodes").size());
        assertEquals(3, graph.getAsJsonArray("edges").size());
        assertEquals(3, graph.get("executable_nodes").getAsInt());
        var edges = graph.getAsJsonArray("edges");
        assertEquals("DIG_DOWN", edges.get(1).getAsJsonObject().get("label").getAsString());
        assertTrue(edges.get(1).getAsJsonObject().get("executable").getAsBoolean());
        assertFalse(edges.get(2).getAsJsonObject().get("executable").getAsBoolean());
        assertEquals(0xFF, edges.get(1).getAsJsonObject().get("color").getAsInt() >>> 24);
        assertEquals(0x50, edges.get(2).getAsJsonObject().get("color").getAsInt() >>> 24);
        assertEquals(2, edges.get(2).getAsJsonObject().get("from").getAsInt());
        assertEquals(3, edges.get(2).getAsJsonObject().get("to").getAsInt());
        assertEquals(63, graph.getAsJsonArray("nodes").get(2).getAsJsonObject().get("y").getAsInt());
    }

    @Test void preservesLongRoutesRatherThanReducingThemToMacroNodes() {
        var steps = new ArrayList<VoxelRoutePlanner.RouteStep>();
        for (int i = 0; i < 200; i++) steps.add(step(i, 64, i == 0 ? VoxelRoutePlanner.Move.START : VoxelRoutePlanner.Move.WALK, false));
        var graph = RouteVisualization.found(new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND, steps, 400, 199, "found"), 200);
        assertEquals(200, graph.getAsJsonArray("nodes").size());
        assertEquals(199, graph.getAsJsonArray("edges").size());
        assertEquals(199, graph.getAsJsonArray("nodes").get(199).getAsJsonObject().get("x").getAsInt());
    }

    @Test void sameCellArrivalHasOneNodeAndFailedSearchCannotBecomeAGraph() {
        var steps = List.of(step(0, 64, VoxelRoutePlanner.Move.START, false));
        assertTrue(RouteVisualization.found(new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND, steps, 0, 0, "found"), 1)
            .getAsJsonArray("edges").isEmpty());
        assertThrows(IllegalArgumentException.class, () -> RouteVisualization.found(
            new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.SEARCH_LIMIT, List.of(), 8192, Double.POSITIVE_INFINITY, "limit"), 0));
        assertTrue(RouteVisualization.clear("replanning").get("clear").getAsBoolean());
    }

    @Test void visualDutyRetainsGettoConfigurationAndClearsWhenCancelledOrSuperseded() {
        var plain = new NativeMotorPlanner();
        var visual = new NativeMotorPlanner();
        List<JsonObject> updates = new ArrayList<>();
        Vec3d goal = new Vec3d(10.25, 57, -4.5);
        plain.getTo(goal);
        visual.getToWithNodes(goal, updates::add);
        assertEquals(plain.status(), visual.status());
        assertEquals("skipped", visual.status().get("destination_filter").getAsString());
        assertEquals("planning", updates.getLast().get("reason").getAsString());
        visual.cancel("test");
        assertEquals("cancelled", updates.getLast().get("reason").getAsString());
        int count = updates.size();
        visual.getTo(goal);
        assertEquals(count, updates.size());
        visual.getToWithNodes(goal, updates::add);
        visual.goTo(goal);
        assertEquals("superseded", updates.getLast().get("reason").getAsString());
    }

    @Test void rendererFailureDoesNotInterruptNavigation() {
        var planner = new NativeMotorPlanner();
        assertDoesNotThrow(() -> planner.getToWithNodes(new Vec3d(1, 64, 0), graph -> { throw new IllegalStateException("renderer missing"); }));
        assertEquals("planning", planner.status().get("state").getAsString());
    }
}
