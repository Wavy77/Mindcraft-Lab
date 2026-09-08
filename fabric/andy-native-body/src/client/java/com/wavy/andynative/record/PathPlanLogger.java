package com.wavy.andynative.record;

import com.wavy.andynative.planner.VoxelRoutePlanner;
import java.io.BufferedWriter;
import java.io.Closeable;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Dedicated planner telemetry. Route probes stay one line each; routes that
 * are actually handed to the motor include every ordered waypoint, break, and
 * placement so the chosen plan can be reconstructed without the debug log.
 */
public final class PathPlanLogger implements Closeable {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/path_plan_log");

    private BufferedWriter writer;
    private Path logPath;
    private long attemptSequence;

    public PathPlanLogger(Path directory) {
        try {
            Files.createDirectories(directory);
            String timestamp = DateTimeFormatter.ISO_INSTANT.format(Instant.now()).replace(':', '-');
            logPath = directory.resolve("path_plans_" + timestamp + ".txt");
            writer = Files.newBufferedWriter(
                logPath,
                StandardCharsets.UTF_8,
                StandardOpenOption.CREATE_NEW,
                StandardOpenOption.WRITE
            );
            writer.write("[schema] andy_native_path_plan_v1\n");
            writer.flush();
            LOGGER.info("Started Andy path-plan log {}", logPath);
        } catch (IOException error) {
            writer = null;
            logPath = null;
            LOGGER.warn("Could not start Andy path-plan log in {}", directory, error);
        }
    }

    public synchronized void recordAttempt(
        long worldTick,
        String kind,
        Vec3d exactPlayerPosition,
        BlockPos requestedStart,
        boolean onGround,
        boolean startBodyClear,
        boolean supportUnderStart,
        List<BlockPos> nearbySupports,
        BlockPos goal,
        boolean allowDigging,
        int preservedBlocks,
        int availablePlacementBlocks,
        VoxelRoutePlanner.Result result,
        boolean includeSteps
    ) {
        if (writer == null) return;
        long attempt = ++attemptSequence;
        try {
            writer.write(String.format(
                Locale.ROOT,
                "[plan %d] world_tick=%d kind=%s player=(%.3f,%.3f,%.3f) requested_start=%s normalized_start=%s on_ground=%s start_body_clear=%s support_under_start=%s nearby_supports=%s goal=%s allow_digging=%s preserved_blocks=%d available_placement_blocks=%d status=%s expanded=%d cost=%s nodes=%d moves=%s breaks=%d placements=%d reason=%s%n",
                attempt,
                worldTick,
                safe(kind),
                exactPlayerPosition.x,
                exactPlayerPosition.y,
                exactPlayerPosition.z,
                coordinate(requestedStart),
                result.steps().isEmpty() ? "NONE" : coordinate(result.steps().getFirst().feet()),
                onGround,
                startBodyClear,
                supportUnderStart,
                positions(nearbySupports),
                coordinate(goal),
                allowDigging,
                preservedBlocks,
                availablePlacementBlocks,
                result.status().name(),
                result.expanded(),
                finite(result.cost()),
                result.steps().size(),
                moveCounts(result.steps()),
                result.steps().stream().mapToInt(step -> step.blocksToBreak().size()).sum(),
                result.steps().stream().mapToInt(step -> step.blocksToPlace().size()).sum(),
                safe(result.reason())
            ));
            if (includeSteps && result.found()) {
                for (int index = 0; index < result.steps().size(); index++) {
                    VoxelRoutePlanner.RouteStep step = result.steps().get(index);
                    writer.write(String.format(
                        Locale.ROOT,
                        "[plan %d step %d] feet=%s move=%s breaks=%s placements=%s%n",
                        attempt,
                        index,
                        coordinate(step.feet()),
                        step.move().name(),
                        positions(step.blocksToBreak()),
                        positions(step.blocksToPlace())
                    ));
                }
                writer.write(String.format(Locale.ROOT, "[end plan %d]%n", attempt));
            }
            writer.flush();
        } catch (IOException error) {
            LOGGER.warn("Could not append Andy path-plan attempt {}", logPath, error);
            closeWriter();
        }
    }

    public synchronized void recordEvent(
        long worldTick,
        String event,
        BlockPos playerFeet,
        int waypointIndex,
        String detail
    ) {
        if (writer == null) return;
        try {
            writer.write(String.format(
                Locale.ROOT,
                "[planner event] world_tick=%d event=%s player_feet=%s waypoint_index=%d detail=%s%n",
                worldTick,
                safe(event),
                coordinate(playerFeet),
                waypointIndex,
                safe(detail)
            ));
            writer.flush();
        } catch (IOException error) {
            LOGGER.warn("Could not append Andy path-plan event {}", logPath, error);
            closeWriter();
        }
    }

    public synchronized Path logPath() {
        return logPath;
    }

    @Override
    public synchronized void close() {
        closeWriter();
    }

    private void closeWriter() {
        if (writer == null) return;
        try {
            writer.close();
        } catch (IOException error) {
            LOGGER.warn("Could not close Andy path-plan log {}", logPath, error);
        } finally {
            writer = null;
        }
    }

    private static String moveCounts(List<VoxelRoutePlanner.RouteStep> steps) {
        Map<VoxelRoutePlanner.Move, Integer> counts = new EnumMap<>(VoxelRoutePlanner.Move.class);
        for (VoxelRoutePlanner.RouteStep step : steps) counts.merge(step.move(), 1, Integer::sum);
        return counts.entrySet().stream()
            .map(entry -> entry.getKey().name() + ":" + entry.getValue())
            .collect(Collectors.joining(",", "[", "]"));
    }

    private static String positions(List<BlockPos> positions) {
        return positions.stream().map(PathPlanLogger::coordinate)
            .collect(Collectors.joining(",", "[", "]"));
    }

    private static String coordinate(BlockPos pos) {
        return pos == null ? "NONE" : pos.getX() + "," + pos.getY() + "," + pos.getZ();
    }

    private static String finite(double value) {
        return Double.isFinite(value) ? String.format(Locale.ROOT, "%.4f", value) : "INF";
    }

    private static String safe(String value) {
        if (value == null || value.isBlank()) return "NONE";
        return value.replaceAll("\\s+", "_");
    }
}
