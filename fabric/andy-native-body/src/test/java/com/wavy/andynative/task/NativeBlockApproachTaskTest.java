package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.planner.PlannerPort;
import com.wavy.andynative.planner.VoxelRoutePlanner;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class NativeBlockApproachTaskTest {
    private static final BlockPos TARGET = new BlockPos(4, 62, 1), FEET = new BlockPos(0, 63, 1);
    private static VoxelRoutePlanner.Result route(BlockPos end) {
        return new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND, List.of(
            new VoxelRoutePlanner.RouteStep(FEET, VoxelRoutePlanner.Move.START, List.of(), List.of()),
            new VoxelRoutePlanner.RouteStep(end, VoxelRoutePlanner.Move.WALK, List.of(), List.of())), 2, 1, "found");
    }
    private static final class Planner implements PlannerPort {
        String state = "idle", outcome, reason;
        int approaches, staging, tactical, observed;
        boolean pending;
        Set<BlockPos> protectedTargets;
        public void goTo(Vec3d goal, MotorSource source, double radius) { fail("Unexpected standalone route"); }
        public void tick(net.minecraft.client.MinecraftClient client, MotorIntentBus bus, long now) {}
        public RouteProbe probe(net.minecraft.client.MinecraftClient client, Vec3d goal) {
            throw new AssertionError("Unexpected per-candidate route probe");
        }
        public void cancel(String reason) { state = "cancelled"; }
        public JsonObject status() { JsonObject s = new JsonObject(); s.addProperty("state", state); return s; }
        public boolean planningPending() { return pending; }
        public void followBlockApproach(BlockApproach approach, MotorSource source, Set<BlockPos> preserved) {
            approaches++; protectedTargets = preserved; state = "running";
        }
        public void followPatchAccess(PatchAccess access, Set<BlockPos> preserved) {
            staging++; protectedTargets = preserved; state = "running";
        }
        public void goToTacticalStepPreserving(TacticalStepGoal goal, MotorSource source, Set<BlockPos> preserved) {
            tactical++; protectedTargets = preserved; state = "running";
        }
        public void observeResourceApproachRoute(VoxelRoutePlanner.Result route) { observed++; }
        public void endResourceApproachDuty(String outcome, String why) { this.outcome = outcome; reason = why; }
    }
    private static final class World implements NativeBlockApproachTask.World {
        boolean loaded = true, visible;
        BlockPos feet = FEET;
        Optional<PlannerPort.BlockApproach> approach = Optional.empty();
        Optional<PlannerPort.PatchAccess> staging = Optional.empty();
        int queries;
        public boolean loaded(BlockPos target) { return loaded; }
        public BlockPos feet() { return feet; }
        public Optional<Vec3d> currentAim(BlockPos target) { return visible ? Optional.of(Vec3d.ofCenter(target)) : Optional.empty(); }
        public Optional<PlannerPort.BlockApproach> approach(PlannerPort planner, BlockPos target) { queries++; return approach; }
        public Optional<PlannerPort.PatchAccess> staging(PlannerPort planner, BlockPos target) { return staging; }
        public BlockPos next(BlockPos target, int sequence, BlockPos queued, Set<BlockPos> rejected) {
            BlockPos candidate = feet.east(); return rejected.contains(candidate) ? null : candidate;
        }
        public BlockPos continuation(BlockPos next, BlockPos target, int sequence) { return next.east(); }
    }

    @Test void currentEyeAcquisitionFinishesWithoutResourceDiscoveryToolsOrReplay() {
        Planner planner = new Planner(); World world = new World(); world.visible = true;
        NativeBlockApproachTask task = new NativeBlockApproachTask(); MotorIntentBus bus = new MotorIntentBus();
        task.start(TARGET, planner, null, 0); task.tick(world, planner, bus, 1);
        assertEquals("succeeded", task.status().get("state").getAsString());
        assertEquals("block_approach_acquired", planner.reason);
        assertEquals(0, world.queries); assertEquals(1, planner.observed);
        assertEquals("gettownodes", task.status().get("task").getAsString());
    }

    @Test void selectedApproachKeepsTargetProtectedAndRequiresLiveVerification() {
        Planner planner = new Planner(); World world = new World();
        world.approach = Optional.of(new PlannerPort.BlockApproach(TARGET, FEET.east(), Vec3d.ofCenter(TARGET), false, false, route(FEET.east())));
        NativeBlockApproachTask task = new NativeBlockApproachTask(); MotorIntentBus bus = new MotorIntentBus();
        task.start(TARGET, planner, null, 0); task.tick(world, planner, bus, 1);
        assertEquals(1, planner.approaches); assertEquals(Set.of(TARGET), planner.protectedTargets);
        assertEquals("running", task.status().get("state").getAsString());
        world.visible = true; task.tick(world, planner, bus, 2);
        assertEquals("succeeded", planner.outcome); assertEquals(0, planner.tactical);
    }

    @Test void pendingSearchDoesNotStartFallback() {
        Planner planner = new Planner(); World world = new World(); planner.pending = true;
        NativeBlockApproachTask task = new NativeBlockApproachTask(); MotorIntentBus bus = new MotorIntentBus();
        task.start(TARGET, planner, null, 0); task.tick(world, planner, bus, 1);
        assertEquals("planning_block_approach", task.status().get("phase").getAsString());
        assertEquals(0, planner.staging); assertEquals(0, planner.tactical);
    }

    @Test void failedDirectApproachReusesSurfaceStagingThenBoundedLocalStep() {
        Planner planner = new Planner(); World world = new World();
        world.staging = Optional.of(new PlannerPort.PatchAccess(FEET.east(), route(FEET.east()), true));
        NativeBlockApproachTask task = new NativeBlockApproachTask(); MotorIntentBus bus = new MotorIntentBus();
        task.start(TARGET, planner, null, 0); task.tick(world, planner, bus, 1); task.tick(world, planner, bus, 2);
        assertEquals(1, planner.staging); assertEquals(0, planner.tactical);
        planner.state = "succeeded"; task.tick(world, planner, bus, 3);
        assertEquals(1, planner.tactical); assertEquals(Set.of(TARGET), planner.protectedTargets);
        planner.state = "failed"; task.tick(world, planner, bus, 4);
        assertEquals("failed", planner.outcome); assertTrue(planner.reason.startsWith("BLOCK_APPROACH_NO_SAFE_STEP"));
    }

    @Test void unloadCancellationAndSafetyPauseKeepTaskLifecycleBounded() {
        Planner planner = new Planner(); World world = new World(); NativeBlockApproachTask task = new NativeBlockApproachTask();
        MotorIntentBus bus = new MotorIntentBus(); task.start(TARGET, planner, null, 0);
        task.pauseForSafety(Duration.ofMinutes(3).toNanos());
        task.tick(world, planner, bus, Duration.ofMinutes(3).toNanos() + 1);
        assertEquals("running", task.status().get("state").getAsString());
        world.loaded = false; task.tick(world, planner, bus, Duration.ofMinutes(3).toNanos() + 2);
        assertEquals("BLOCK_APPROACH_TARGET_NOT_LOADED", planner.reason);
        task.start(TARGET, planner, null, 0); task.cancel(planner, bus, "remote_cancel");
        assertEquals("interrupted", planner.outcome); assertEquals("remote_cancel", planner.reason);
    }
}
