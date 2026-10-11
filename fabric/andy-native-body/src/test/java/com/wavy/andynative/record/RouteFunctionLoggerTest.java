package com.wavy.andynative.record;

import static org.junit.jupiter.api.Assertions.*;

import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.control.NativeInventoryAutomation;
import com.wavy.andynative.planner.NativeMotorPlanner;
import com.wavy.andynative.planner.ScaffoldMaterialService;
import com.wavy.andynative.planner.VoxelRoutePlanner;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class RouteFunctionLoggerTest {
    @TempDir Path directory;

    @Test void recordsActualFunctionsAndBuiltinStepsOnceAcrossReplans() throws Exception {
        var logger = new RouteFunctionLogger(directory);
        var duty = logger.begin("mining_approach", new Vec3d(1.5, 63, 0.5), MotorSource.AUTONOMOUS);
        BlockPos start = new BlockPos(0, 64, 0);
        var walk = new VoxelRoutePlanner.RouteStep(start.east(), VoxelRoutePlanner.Move.WALK, List.of(), List.of());
        duty.beginStep(10, 1, start, walk, false);
        duty.beginStep(11, 1, start, walk, false);
        duty.completeThrough(12, 2);
        var down = new VoxelRoutePlanner.RouteStep(start.east().down(), VoxelRoutePlanner.Move.DIG_DOWN,
            List.of(start.east().down()), List.of());
        duty.beginStep(13, 2, start.east(), down, true);
        duty.beginStep(14, 2, start.east(), down, true);
        duty.completeThrough(15, 3);
        duty.restart(15, "observe_and_replan", "observed_terrain_edit");
        duty.beginStep(16, 1, down.feet(), new VoxelRoutePlanner.RouteStep(down.feet().east(),
            VoxelRoutePlanner.Move.WALK, List.of(), List.of()), false);
        duty.finish(17, "succeeded", "arrival_verified");
        logger.close();
        String text = Files.readString(duty.path());
        assertTrue(duty.path().getFileName().toString().matches("[0-9T.Z-]+_mining_approach\\.txt"));
        assertEquals(3, text.lines().filter(line -> line.startsWith("[step start]")).count());
        assertEquals(3, text.lines().filter(line -> line.startsWith("[step end]")).count());
        assertTrue(text.contains("executor=primitive function=digdown(64,63)"));
        assertTrue(text.contains("executor=builtin function=NONE handler=navigate move=WALK"));
        assertTrue(text.contains("declared_cost=1"));
        assertTrue(text.contains("outcome=succeeded"));
        assertTrue(text.contains("primitive_calls=1 builtin_steps=2 route_restarts=1"));
        assertEquals(1, text.lines().filter(line -> line.startsWith("[duty end]")).count());
    }

    @Test void closesInterruptedStepsAndKeepsConcurrentDutiesSeparate() throws Exception {
        var logger = new RouteFunctionLogger(directory);
        var first = logger.begin("../Go To\n", Vec3d.ZERO, MotorSource.AUTONOMOUS);
        var second = logger.begin("go_to", Vec3d.ZERO, MotorSource.REPLAY);
        assertNotEquals(first.path(), second.path());
        assertEquals(directory, first.path().getParent());
        first.beginStep(1, 1, BlockPos.ORIGIN, new VoxelRoutePlanner.RouteStep(BlockPos.ORIGIN.east(),
            VoxelRoutePlanner.Move.DIG_HORIZONTAL, List.of(BlockPos.ORIGIN.east()), List.of()), false);
        first.restart(2, "replan", "terrain_changed");
        first.finish(3, "failed", "no_route");
        logger.close();
        assertTrue(Files.readString(first.path()).contains("outcome=interrupted reason=terrain_changed"));
        assertTrue(Files.readString(first.path()).contains("executor=builtin function=NONE handler=dig_and_navigate"));
        assertTrue(Files.readString(first.path()).contains("outcome=failed"));
        assertTrue(Files.readString(second.path()).contains("outcome=interrupted reason=body_shutdown"));
    }

    @Test void plannerCreatesOneFilePerRequestAndFinalizesSupersededAndCancelledDuties() throws Exception {
        var logger = new RouteFunctionLogger(directory);
        var planner = new NativeMotorPlanner(null, null, new ScaffoldMaterialService(),
            new NativeInventoryAutomation("route_function_test"), logger);
        try (var files = Files.list(directory)) { assertEquals(0, files.count()); }
        planner.goTo(Vec3d.ZERO, MotorSource.AUTONOMOUS, 0.65);
        Path first = Path.of(planner.status().get("function_log").getAsString());
        planner.goTo(new Vec3d(1, 2, 3), MotorSource.AUTONOMOUS, 0.65);
        Path second = Path.of(planner.status().get("function_log").getAsString());
        planner.cancel("operator_stop");
        logger.close();
        assertNotEquals(first, second);
        assertTrue(Files.readString(first).contains("outcome=superseded reason=new_navigation_request"));
        assertTrue(Files.readString(second).contains("outcome=cancelled reason=operator_stop"));
        assertTrue(Files.readString(second).contains("steps=0 primitive_calls=0 builtin_steps=0"));
        try (var files = Files.list(directory)) { assertEquals(2, files.count()); }
    }

    @Test void unwritableLogDestinationDoesNotBlockNavigation() throws Exception {
        Path file = directory.resolve("file");
        Files.writeString(file, "occupied");
        var logger = new RouteFunctionLogger(file);
        assertNull(logger.begin("go_to", Vec3d.ZERO, MotorSource.AUTONOMOUS));
        logger.close();
        assertEquals("occupied", Files.readString(file));
    }

    @Test void gettoStartsNormalAStarTravelWithItsOwnNamedFunctionDuty() throws Exception {
        var logger = new RouteFunctionLogger(directory);
        var planner = new NativeMotorPlanner(null, null, new ScaffoldMaterialService(),
            new NativeInventoryAutomation("getto_test"), logger);
        planner.getTo(new Vec3d(12, 63, -7));
        var status = planner.status();
        assertEquals("planning", status.get("state").getAsString());
        assertEquals("native_voxel_astar_v1", status.get("implementation").getAsString());
        assertEquals("voxel-v1", status.get("route_cost_profile").getAsString());
        assertEquals("skipped", status.get("destination_filter").getAsString());
        assertEquals("AUTONOMOUS", status.get("motor_source").getAsString());
        assertEquals(12, status.getAsJsonObject("goal").get("x").getAsDouble());
        assertEquals(63, status.getAsJsonObject("goal").get("y").getAsDouble());
        assertEquals(-7, status.getAsJsonObject("goal").get("z").getAsDouble());
        Path path = Path.of(status.get("function_log").getAsString());
        assertTrue(path.getFileName().toString().endsWith("_getto.txt"));
        planner.cancel("operator_stop");
        logger.close();
        String text = Files.readString(path);
        assertTrue(text.contains("name=getto source=AUTONOMOUS goal=(12.000,63.000,-7.000)"));
        assertTrue(text.contains("outcome=cancelled reason=operator_stop"));
        assertTrue(text.contains("destination_filter=skipped"));
    }

    @Test void gettoFilterModeSurvivesSafetyReplanAndDoesNotLeakToNextNormalDuty() throws Exception {
        var logger = new RouteFunctionLogger(directory);
        var planner = new NativeMotorPlanner(null, null, new ScaffoldMaterialService(),
            new NativeInventoryAutomation("filter_mode_test"), logger);
        planner.getTo(new Vec3d(12, 56, -7));
        Path gettoLog = Path.of(planner.status().get("function_log").getAsString());
        planner.pauseForSafety(1_000_000);
        assertEquals("planning", planner.status().get("state").getAsString());
        assertEquals("skipped", planner.status().get("destination_filter").getAsString());
        assertEquals(gettoLog.toString(), planner.status().get("function_log").getAsString());
        planner.goTo(Vec3d.ZERO, MotorSource.AUTONOMOUS, 0.65);
        Path normalLog = Path.of(planner.status().get("function_log").getAsString());
        assertEquals("applied", planner.status().get("destination_filter").getAsString());
        planner.cancel("test_complete");
        logger.close();
        assertTrue(Files.readString(gettoLog).contains("event=safety_pause"));
        assertTrue(Files.readString(gettoLog).contains("destination_filter=skipped"));
        assertTrue(Files.readString(normalLog).contains("destination_filter=applied"));
    }
}
