package com.wavy.andynative.record;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.planner.NativeMotorPlanner;
import com.wavy.andynative.planner.ScaffoldMaterialService;
import com.wavy.andynative.planner.VoxelRoutePlanner;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class ResourceApproachDutyTest {
    @TempDir Path directory;
    private static VoxelRoutePlanner.Result route(BlockPos from, BlockPos to) {
        return new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND, List.of(
            new VoxelRoutePlanner.RouteStep(from, VoxelRoutePlanner.Move.START, List.of(), List.of()),
            new VoxelRoutePlanner.RouteStep(to, VoxelRoutePlanner.Move.WALK, List.of(), List.of())), 20, 3, "found");
    }

    @Test void oneCommandDutySpansResourceStagesAndKeepsTheFinalObservedRoute() throws Exception {
        var logger = new RouteFunctionLogger(directory);
        var planner = new NativeMotorPlanner(null, null, new ScaffoldMaterialService(), new NativeInventoryAutomation("test"), logger);
        List<JsonObject> updates = new ArrayList<>();
        var target = new BlockPos(4, 61, 0);
        Path log = Path.of(planner.beginResourceApproachDuty("gettownodes", target, updates::add));
        planner.goTo(new Vec3d(3.5, 64, 0.5));
        planner.observeResourceApproachRoute(route(new BlockPos(0, 64, 0), new BlockPos(3, 64, 0)));
        int before = updates.size();
        planner.cancel("mining_approach_arrived");
        assertEquals(before, updates.size()); // Stage cancellation must not erase the visual result.
        assertFalse(Files.readString(log).contains("[duty end]"));
        planner.goTo(new Vec3d(3.5, 62, 0.5));
        planner.observeResourceApproachRoute(route(new BlockPos(3, 62, 1), new BlockPos(3, 62, 0)));
        assertEquals(log.toString(), planner.status().get("function_log").getAsString());
        assertEquals("grid_route", planner.status().get("walking_geometry").getAsString());
        planner.endResourceApproachDuty("succeeded", "ready_to_mine");
        planner.cancel("resource_approach_complete");
        assertEquals("found", updates.getLast().get("state").getAsString());
        var text = Files.readString(log);
        assertTrue(text.contains("name=gettownodes")); assertTrue(text.contains("outcome=succeeded reason=ready_to_mine"));
        try (var files = Files.list(directory)) { assertEquals(1, files.count()); }
        before = updates.size();
        planner.goTo(Vec3d.ZERO);
        planner.observeResourceApproachRoute(route(new BlockPos(0, 64, 0), new BlockPos(1, 64, 0)));
        assertEquals(before, updates.size()); // Later collection cannot inherit the test observer.
        logger.close();
    }

    @Test void failedOrCancelledOuterDutyClearsItsVisualization() {
        var planner = new NativeMotorPlanner(); List<JsonObject> updates = new ArrayList<>();
        planner.beginResourceApproachDuty("gettownodes", new BlockPos(2, 63, 0), updates::add);
        planner.observeResourceApproachRoute(route(new BlockPos(0, 64, 0), new BlockPos(1, 64, 0)));
        planner.endResourceApproachDuty("failed", "target_changed");
        assertTrue(updates.getLast().get("clear").getAsBoolean());
        assertEquals("target_changed", updates.getLast().get("reason").getAsString());
    }

    @Test void directLegacyVisualizationHasItsOwnDutyNameAndLiteralGoal() throws Exception {
        var logger = new RouteFunctionLogger(directory);
        var planner = new NativeMotorPlanner(null, null, new ScaffoldMaterialService(), new NativeInventoryAutomation("test"), logger);
        List<JsonObject> updates = new ArrayList<>();
        planner.getToWithNodes(new Vec3d(12.25, 63.5, -7.75), updates::add);
        Path log = Path.of(planner.status().get("function_log").getAsString());
        assertTrue(log.getFileName().toString().endsWith("_gettownodeslegacy.txt"));
        assertEquals("skipped", planner.status().get("destination_filter").getAsString());
        assertEquals("verified_any_angle", planner.status().get("walking_geometry").getAsString());
        planner.cancel("test");
        String text = Files.readString(log);
        assertTrue(text.contains("name=gettownodeslegacy"));
        assertTrue(text.contains("goal=(12.250,63.500,-7.750)"));
        assertTrue(updates.getLast().get("clear").getAsBoolean());
        logger.close();
    }
}
