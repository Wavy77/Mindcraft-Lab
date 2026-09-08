package com.wavy.andynative.record;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.wavy.andynative.planner.VoxelRoutePlanner;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

final class PathPlanLoggerTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void recordsStartDiagnosticsAndEveryExecutableRouteStep() throws Exception {
        PathPlanLogger logger = new PathPlanLogger(temporaryDirectory);
        VoxelRoutePlanner.Result route = new VoxelRoutePlanner.Result(
            VoxelRoutePlanner.Status.FOUND,
            List.of(
                new VoxelRoutePlanner.RouteStep(
                    new BlockPos(-410, 64, 230),
                    VoxelRoutePlanner.Move.START,
                    List.of(),
                    List.of()
                ),
                new VoxelRoutePlanner.RouteStep(
                    new BlockPos(-409, 64, 230),
                    VoxelRoutePlanner.Move.SLOW_BRIDGE,
                    List.of(),
                    List.of(new BlockPos(-409, 63, 230))
                )
            ),
            12,
            3.15,
            "route found"
        );

        logger.recordAttempt(
            3403030L,
            "execute",
            new Vec3d(-409.708, 64.0, 230.425),
            new BlockPos(-410, 64, 230),
            true,
            true,
            false,
            List.of(new BlockPos(-411, 63, 230)),
            new BlockPos(-409, 64, 230),
            true,
            0,
            4,
            route,
            true
        );
        Path path = logger.logPath();
        logger.close();

        String output = Files.readString(path);
        assertTrue(output.contains("[schema] andy_native_path_plan_v1"));
        assertTrue(output.contains("support_under_start=false"));
        assertTrue(output.contains("nearby_supports=[-411,63,230]"));
        assertTrue(output.contains("status=FOUND"));
        assertTrue(output.contains("move=SLOW_BRIDGE"));
        assertTrue(output.contains("placements=[-409,63,230]"));
        assertEquals(3, output.lines().filter(line -> line.startsWith("[plan 1")).count());
    }

    @Test
    void keepsFailedProbeToOneDiagnosticLine() throws Exception {
        PathPlanLogger logger = new PathPlanLogger(temporaryDirectory);
        VoxelRoutePlanner.Result failure = new VoxelRoutePlanner.Result(
            VoxelRoutePlanner.Status.INVALID_START,
            List.of(),
            0,
            Double.POSITIVE_INFINITY,
            "no standable start near player"
        );
        logger.recordAttempt(
            1L,
            "probe",
            Vec3d.ZERO,
            BlockPos.ORIGIN,
            true,
            true,
            false,
            List.of(BlockPos.ORIGIN.west().down()),
            new BlockPos(10, 64, 10),
            true,
            0,
            0,
            failure,
            false
        );
        Path path = logger.logPath();
        logger.close();

        List<String> lines = Files.readAllLines(path);
        assertEquals(2, lines.size());
        assertTrue(lines.get(1).contains("kind=probe"));
        assertTrue(lines.get(1).contains("status=INVALID_START"));
        assertTrue(lines.get(1).contains("cost=INF"));
        assertTrue(lines.get(1).contains("reason=no_standable_start_near_player"));
    }
}
