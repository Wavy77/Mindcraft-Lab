package com.wavy.andynative.record;

import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.planner.VoxelRoutePlanner;
import com.wavy.andynative.planner.DestinationFilter;
import java.io.BufferedWriter;
import java.io.Closeable;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** One execution journal per navigation request, retained across its replans. */
public final class RouteFunctionLogger implements Closeable {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/function_log");
    private final Path directory;
    private final Set<Duty> active = java.util.Collections.synchronizedSet(new HashSet<>());

    public RouteFunctionLogger(Path directory) {
        this.directory = directory;
    }

    public Duty begin(String name, Vec3d goal, MotorSource source) {
        return begin(name, goal, source, DestinationFilter.Mode.APPLY);
    }

    public Duty begin(String name, Vec3d goal, MotorSource source, DestinationFilter.Mode destinationFilter) {
        String dutyName = safe(name).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "_")
            .replaceAll("^_+|_+$", "");
        if (dutyName.isEmpty()) dutyName = "route";
        Instant timestamp = Instant.now();
        try {
            Files.createDirectories(directory);
            for (int retry = 0; retry < 100; retry++) {
                String time = DateTimeFormatter.ISO_INSTANT.format(timestamp.plusNanos(retry)).replace(':', '-');
                Path path = directory.resolve(time + "_" + dutyName + ".txt");
                try {
                    BufferedWriter writer = Files.newBufferedWriter(path, StandardCharsets.UTF_8,
                        StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
                    Duty duty = new Duty(path, writer);
                    active.add(duty);
                    duty.write("[schema] andy_native_route_functions_v1");
                    duty.write(String.format(Locale.ROOT,
                        "[duty start] time=%s name=%s source=%s goal=(%.3f,%.3f,%.3f) destination_filter=%s",
                        timestamp, dutyName, source.name(), goal.x, goal.y, goal.z, destinationFilter.logValue()));
                    return duty;
                } catch (FileAlreadyExistsException collision) {
                    // Preserve both duties even if they begin at the same instant.
                }
            }
            throw new IOException("could not allocate unique duty filename");
        } catch (IOException error) {
            LOGGER.warn("Could not open route function log in {}", directory, error);
            return null;
        }
    }

    @Override public void close() {
        List<Duty> snapshot;
        synchronized (active) { snapshot = List.copyOf(active); }
        for (Duty duty : snapshot) duty.finish(-1, "interrupted", "body_shutdown");
    }

    public final class Duty {
        private final Path path;
        private BufferedWriter writer;
        private int revision;
        private int sequence;
        private int primitiveCalls;
        private int builtinSteps;
        private String lastKey;
        private int activeSequence;
        private int activeWaypoint = -1;

        private Duty(Path path, BufferedWriter writer) {
            this.path = path;
            this.writer = writer;
        }

        public Path path() { return path; }

        /** Called at actual dispatch, never during A* expansion or a probe. */
        public synchronized void beginStep(long tick, int waypoint, BlockPos from,
            VoxelRoutePlanner.RouteStep step, boolean callsDigDown) {
            if (writer == null) return;
            String key = revision + ":" + waypoint;
            if (key.equals(lastKey)) return;
            endStep(tick, "completed", "next_waypoint");
            lastKey = key;
            activeSequence = ++sequence;
            activeWaypoint = waypoint;
            String function = "NONE";
            if (callsDigDown) {
                primitiveCalls++;
                function = "digdown(" + from.getY() + "," + step.feet().getY() + ")";
            } else builtinSteps++;
            write(String.format(Locale.ROOT,
                "[step start] time=%s tick=%d seq=%d route=%d waypoint=%d executor=%s function=%s handler=%s move=%s from=%s to=%s breaks=%s placements=%s%s",
                Instant.now(), tick, activeSequence, revision, waypoint,
                callsDigDown ? "primitive" : "builtin", function,
                callsDigDown ? "NativeDigDownTask" : builtinHandler(step.move()),
                step.move(), coordinate(from), coordinate(step.feet()), positions(step.blocksToBreak()),
                positions(step.blocksToPlace()), callsDigDown ? " declared_cost=" + (from.getY() - step.feet().getY()) : ""));
        }

        public synchronized void motorCall(long tick, String function, String adapter, String detail) {
            write(String.format(Locale.ROOT, "[motor call] time=%s tick=%d function=%s adapter=%s detail=%s",
                Instant.now(), tick, safe(function), safe(adapter), safe(detail)));
        }

        public synchronized void completeThrough(long tick, int nextWaypoint) {
            if (activeWaypoint >= 0 && activeWaypoint < nextWaypoint) {
                endStep(tick, "completed", "waypoint_verified");
            }
        }

        public synchronized void restart(long tick, String event, String reason) {
            endStep(tick, "interrupted", reason);
            revision++;
            lastKey = null;
            write(String.format(Locale.ROOT, "[route event] time=%s tick=%d route=%d event=%s reason=%s",
                Instant.now(), tick, revision, safe(event), safe(reason)));
        }

        public synchronized void finish(long tick, String outcome, String reason) {
            if (writer == null) return;
            // An active waypoint is only complete after the motor verifies it.
            endStep(tick, "succeeded".equals(outcome) ? "completed" : "interrupted", reason);
            write(String.format(Locale.ROOT,
                "[duty end] time=%s tick=%d outcome=%s reason=%s steps=%d primitive_calls=%d builtin_steps=%d route_restarts=%d",
                Instant.now(), tick, safe(outcome), safe(reason), sequence, primitiveCalls, builtinSteps, revision));
            closeWriter();
        }

        private void endStep(long tick, String outcome, String reason) {
            if (activeWaypoint < 0) return;
            write(String.format(Locale.ROOT, "[step end] time=%s tick=%d seq=%d outcome=%s reason=%s",
                Instant.now(), tick, activeSequence, safe(outcome), safe(reason)));
            activeWaypoint = -1;
        }

        private void write(String line) {
            if (writer == null) return;
            try {
                writer.write(line);
                writer.newLine();
                writer.flush();
            } catch (IOException error) {
                LOGGER.warn("Could not append route function log {}", path, error);
                closeWriter();
            }
        }

        private void closeWriter() {
            if (writer != null) {
                try { writer.close(); }
                catch (IOException error) { LOGGER.warn("Could not close route function log {}", path, error); }
                writer = null;
            }
            active.remove(this);
        }
    }

    private static String builtinHandler(VoxelRoutePlanner.Move move) {
        return switch (move) {
            case DIG_HORIZONTAL, DIG_UP, DIG_DOWN -> "dig_and_navigate";
            case SLOW_BRIDGE -> "executeSlowBridge";
            case SPRINT_JUMP -> "executeSprintJump";
            case PLACE_UP -> "placeSupport_and_navigate";
            default -> "navigate";
        };
    }

    private static String coordinate(BlockPos pos) {
        return pos.getX() + "," + pos.getY() + "," + pos.getZ();
    }

    private static String positions(List<BlockPos> positions) {
        return positions.stream().map(RouteFunctionLogger::coordinate).collect(Collectors.joining(",", "[", "]"));
    }

    private static String safe(String value) {
        return value == null || value.isBlank() ? "none" : value.replaceAll("\\s+", "_");
    }
}
