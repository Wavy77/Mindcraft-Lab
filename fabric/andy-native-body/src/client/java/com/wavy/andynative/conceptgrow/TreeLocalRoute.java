package com.wavy.andynative.conceptgrow;

import com.wavy.andynative.planner.LocalTraversalPlanner;
import com.wavy.andynative.planner.VoxelRoutePlanner;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;

/** Binds the reusable A* planner to nearby stances around a discovered log. */
final class TreeLocalRoute {
    private static final long STALL_NANOS = 3_000_000_000L;
    private static final long RETRY_NANOS = 750_000_000L;

    private VoxelRoutePlanner.SearchSession search;
    private VoxelRoutePlanner.Result result;
    private BlockPos start;
    private int next;
    private long stepStarted, retryAt;
    private String phase = "planning_local_route";

    String phase() { return phase; }
    VoxelRoutePlanner.Result result() { return result; }

    void pause(long elapsed) {
        stepStarted += elapsed;
        retryAt += elapsed;
    }

    BlockPos waypoint(MinecraftClient client, BlockPos log, long now) {
        var player = client.player;
        var feet = player.getBlockPos();
        var world = new MinecraftGrowWorld(client);
        if (result != null && result.found()) {
            var steps = result.steps();
            if (next < steps.size() && reached(client, steps.get(next).feet())) {
                next++;
                stepStarted = now;
            }
            var previous = steps.get(next - 1).feet();
            if (next == steps.size() && player.isOnGround() && feet.equals(previous)
                && LocalTraversalPlanner.standable(world, previous)) {
                phase = "at_local_stance";
                return null;
            }
            if (next < steps.size()) {
                var step = steps.get(next);
                boolean onRoute = !player.isOnGround() || feet.equals(previous) || feet.equals(step.feet());
                if (onRoute && now - stepStarted < STALL_NANOS
                    && LocalTraversalPlanner.canTraverse(world, previous, step)) {
                    phase = "following_local_route";
                    return step.feet();
                }
            }
            result = null;
            phase = "replanning_local_route";
            retryAt = now;
            return null;
        }

        if (!player.isOnGround() || now < retryAt) return null;
        phase = "planning_local_route";
        if (search == null || !feet.equals(start)) {
            if (!LocalTraversalPlanner.standable(world, feet)) {
                phase = "no_local_route";
                retryAt = now + RETRY_NANOS;
                return null;
            }
            start = feet;
            search = LocalTraversalPlanner.start(world, feet, stances(client, world, log));
        }
        result = LocalTraversalPlanner.advance(search);
        if (result.status() == VoxelRoutePlanner.Status.SEARCHING) return null;
        search = null;
        if (!result.found()) {
            phase = "no_local_route";
            retryAt = now + RETRY_NANOS;
            return null;
        }
        next = 1;
        stepStarted = now;
        return waypoint(client, log, now);
    }

    private static boolean reached(MinecraftClient client, BlockPos waypoint) {
        var player = client.player;
        return player.isOnGround() && player.getBlockPos().equals(waypoint)
            && Math.hypot(player.getX() - waypoint.getX() - .5, player.getZ() - waypoint.getZ() - .5) <= .32;
    }

    private static List<BlockPos> stances(MinecraftClient client, MinecraftGrowWorld world, BlockPos log) {
        var nearby = new ArrayList<BlockPos>();
        var visible = new ArrayList<BlockPos>();
        var center = Vec3d.ofCenter(log);
        double eyeHeight = client.player.getEyeY() - client.player.getY();
        double reach = client.player.getBlockInteractionRange();
        for (int dx = -1; dx <= 1; dx++) {
            for (int dz = -1; dz <= 1; dz++) {
                for (int dy = -4; dy <= 1; dy++) {
                    var feet = log.add(dx, dy, dz);
                    var eye = Vec3d.ofBottomCenter(feet).add(0, eyeHeight, 0);
                    if (eye.squaredDistanceTo(center) > reach * reach || !LocalTraversalPlanner.standable(world, feet)) continue;
                    nearby.add(feet);
                    var hit = client.world.raycast(new RaycastContext(eye, center, RaycastContext.ShapeType.OUTLINE,
                        RaycastContext.FluidHandling.NONE, client.player));
                    if (hit.getType() == HitResult.Type.BLOCK && hit.getBlockPos().equals(log)) visible.add(feet);
                }
            }
        }
        // A covered trunk can still be approached for the configured clearance stage.
        return visible.isEmpty() ? nearby : visible;
    }
}
