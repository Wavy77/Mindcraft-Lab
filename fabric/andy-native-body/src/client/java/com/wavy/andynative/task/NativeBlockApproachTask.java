package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.planner.BlockInteractionGoal;
import com.wavy.andynative.planner.NativeMotorPlanner;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.VoxelRoutePlanner;
import java.time.Duration;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Consumer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/** Approach a loaded block/location. Collection eligibility and target attack are separate duties. */
public final class NativeBlockApproachTask {
    private static final long TIMEOUT = Duration.ofMinutes(2).toNanos();
    private static final int MAX_LOCAL_STEPS = 48;
    private BlockPos target, next, continuation;
    private String state = "idle", phase = "idle", reason = "", functionLog = "";
    private long started;
    private int steps;
    private boolean changed;
    private final Set<BlockPos> rejected = new LinkedHashSet<>();
    private final Map<BlockPos, Integer> visits = new HashMap<>();

    /** World queries are geometry only; callers cannot supply resource or tool eligibility. */
    interface World {
        boolean loaded(BlockPos target);
        BlockPos feet();
        Optional<Vec3d> currentAim(BlockPos target);
        Optional<PlannerPort.BlockApproach> approach(PlannerPort planner, BlockPos target);
        Optional<PlannerPort.PatchAccess> staging(PlannerPort planner, BlockPos target);
        BlockPos next(BlockPos target, int sequence, BlockPos queued, Set<BlockPos> rejected);
        BlockPos continuation(BlockPos next, BlockPos target, int sequence);
    }

    public void start(BlockPos target, PlannerPort planner, Consumer<JsonObject> observer, long now) {
        this.target = target.toImmutable();
        next = continuation = null;
        steps = 0;
        rejected.clear();
        visits.clear();
        reason = "";
        started = now;
        state = "running";
        phase = "planning_block_approach";
        functionLog = planner.beginResourceApproachDuty("gettownodes", target, observer);
        changed = true;
    }

    public void tick(MinecraftClient client, PlannerPort planner, MotorIntentBus bus, long now) {
        if (!"running".equals(state)) return;
        if (client.player == null || client.world == null) {
            finish(planner, bus, "failed", "BODY_NOT_IN_WORLD");
            return;
        }
        tick(new World() {
            public boolean loaded(BlockPos p) {
                return !client.world.isOutOfHeightLimit(p) && client.world.isChunkLoaded(p);
            }
            public BlockPos feet() { return NativeMotorPlanner.playerFeet(client); }
            public Optional<Vec3d> currentAim(BlockPos p) { return BlockInteractionGoal.currentAim(client, p); }
            public Optional<PlannerPort.BlockApproach> approach(PlannerPort port, BlockPos p) {
                return port.planBlockApproach(client, List.of(p));
            }
            public Optional<PlannerPort.PatchAccess> staging(PlannerPort port, BlockPos p) {
                return port.planSurfaceAccess(client, ResourceTravelHierarchy.stagingCandidates(client, p), Set.of(p));
            }
            public BlockPos next(BlockPos p, int sequence, BlockPos queued, Set<BlockPos> failed) {
                return ResourceTravelHierarchy.nextExcavationStep(client, feet(), p, sequence, queued, failed, Set.of(p));
            }
            public BlockPos continuation(BlockPos n, BlockPos p, int sequence) {
                return ResourceTravelHierarchy.continuationAfter(n, p, sequence, Set.of(p));
            }
        }, planner, bus, now);
    }

    void tick(World world, PlannerPort planner, MotorIntentBus bus, long now) {
        if (!"running".equals(state)) return;
        if (!world.loaded(target)) {
            finish(planner, bus, "failed", "BLOCK_APPROACH_TARGET_NOT_LOADED");
            return;
        }
        if (now - started > TIMEOUT) {
            finish(planner, bus, "failed", "BLOCK_APPROACH_TIMEOUT");
            return;
        }
        // Continuous live acquisition can finish an intermediate route as soon as the target is reachable.
        if (world.currentAim(target).isPresent()) {
            var route = new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND,
                List.of(new VoxelRoutePlanner.RouteStep(world.feet(), VoxelRoutePlanner.Move.START, List.of(), List.of())),
                0, 0.0, "current_eye_block_approach");
            if ("planning_block_approach".equals(phase)) planner.observeResourceApproachRoute(route);
            finish(planner, bus, "succeeded", "block_approach_acquired");
            return;
        }
        switch (phase) {
            case "planning_block_approach" -> {
                var approach = world.approach(planner, target);
                if (planner.planningPending()) return;
                if (approach.isPresent()) {
                    planner.followBlockApproach(approach.get(), MotorSource.AUTONOMOUS, Set.of(target));
                    setPhase("approaching_block");
                } else setPhase("planning_staging");
            }
            case "planning_staging" -> {
                var access = world.staging(planner, target);
                if (planner.planningPending()) return;
                if (access.isPresent()) {
                    planner.followPatchAccess(access.get(), Set.of(target));
                    setPhase("approaching_staging");
                } else localStep(world, planner, bus);
            }
            case "approaching_block", "approaching_staging", "excavating_toward_block" -> {
                String movement = planner.status().get("state").getAsString();
                if (!Set.of("succeeded", "failed", "cancelled").contains(movement)) return;
                if ("excavating_toward_block".equals(phase)) {
                    if ("succeeded".equals(movement)) {
                        steps++;
                        visits.merge(world.feet(), 1, Integer::sum);
                        if (!world.feet().equals(next)) continuation = null;
                    } else {
                        rejected.add(next);
                        continuation = null;
                    }
                }
                planner.cancel("block_approach_stage_complete");
                localStep(world, planner, bus);
            }
            default -> finish(planner, bus, "failed", "BLOCK_APPROACH_INVALID_PHASE");
        }
    }

    private void localStep(World world, PlannerPort planner, MotorIntentBus bus) {
        if (steps >= MAX_LOCAL_STEPS || visits.getOrDefault(world.feet(), 0) >= 3) {
            finish(planner, bus, "failed", "BLOCK_APPROACH_LOCAL_LIMIT");
            return;
        }
        next = world.next(target, steps, continuation, rejected);
        if (next == null) {
            finish(planner, bus, "failed", "BLOCK_APPROACH_NO_SAFE_STEP:" + planner.lastPlanningReason());
            return;
        }
        continuation = world.continuation(next, target, steps);
        planner.goToTacticalStepPreserving(new PlannerPort.TacticalStepGoal(next,
            continuation == null ? List.of() : List.of(continuation, continuation.up())),
            MotorSource.AUTONOMOUS, Set.of(target));
        setPhase("excavating_toward_block");
    }

    private void setPhase(String value) { phase = value; changed = true; }

    private void finish(PlannerPort planner, MotorIntentBus bus, String outcome, String why) {
        planner.endResourceApproachDuty(outcome, why);
        planner.cancel("block_approach_" + outcome);
        bus.release(MotorSource.AUTONOMOUS);
        state = outcome;
        reason = why;
        setPhase(outcome);
    }

    public void cancel(PlannerPort planner, MotorIntentBus bus, String why) {
        if ("running".equals(state)) finish(planner, bus, "interrupted", why);
    }

    public void pauseForSafety(long elapsed) { if ("running".equals(state)) started += Math.max(0, elapsed); }
    public boolean consumeStatusChanged() { boolean value = changed; changed = false; return value; }

    public JsonObject status() {
        JsonObject result = new JsonObject();
        result.addProperty("schema", "native_task_status_v1");
        result.addProperty("task", "gettownodes");
        result.addProperty("approach_only", true);
        result.addProperty("state", state);
        result.addProperty("phase", phase);
        result.addProperty("reason", reason);
        result.addProperty("function_log", functionLog);
        result.addProperty("local_steps", steps);
        result.addProperty("selection_strategy", "shared_block_approach");
        if (target != null) {
            JsonObject coordinate = new JsonObject();
            coordinate.addProperty("x", target.getX());
            coordinate.addProperty("y", target.getY());
            coordinate.addProperty("z", target.getZ());
            result.add("target_coord", coordinate);
        }
        return result;
    }
}
