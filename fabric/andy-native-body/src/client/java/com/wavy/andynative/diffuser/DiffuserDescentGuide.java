package com.wavy.andynative.diffuser;

import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;

/** Reverse support probes suggest bearings around steep drops. Rollouts still solve and validate the motion. */
final class DiffuserDescentGuide {
    private static final int MAX_PROBES = 1500;
    private final GhostPhysics physics;
    private final Vec3d start;
    private final Vec3d goal;
    private final Map<BlockPos, Footing> known = new HashMap<>();
    private final ArrayDeque<Footing> queued = new ArrayDeque<>();
    private boolean ready;
    private boolean reachesStart;

    private record Footing(Vec3d feet, Footing towardGoal, int steps) {}

    DiffuserDescentGuide(GhostPhysics physics, Vec3d start, Vec3d goal) {
        this.physics = physics;
        this.start = start;
        this.goal = goal;
        Vec3d center = Vec3d.ofBottomCenter(BlockPos.ofFloored(goal));
        double floor = physics.floorHeight(center, .65, .45, Map.of());
        if (Double.isFinite(floor) && Math.abs(floor - goal.y) <= .2)
            add(new Footing(new Vec3d(center.x, floor, center.z), null, 0));
        ready = queued.isEmpty();
    }

    boolean advance(long deadline) {
        while (!ready && System.nanoTime() < deadline) {
            var current = queued.poll();
            if (current == null || known.size() >= MAX_PROBES) {
                ready = true;
                break;
            }
            if (current.feet().subtract(start).horizontalLength() < .9 && Math.abs(current.feet().y - start.y) < .65) {
                reachesStart = true;
                ready = true;
                break;
            }
            for (Direction direction : Direction.Type.HORIZONTAL) {
                Vec3d column = current.feet().add(direction.getOffsetX(), 0, direction.getOffsetZ());
                if (!withinBounds(column)) continue;
                double probeY = column.y;
                for (int bands = 0; bands < 3; bands++) {
                    var probe = new Vec3d(column.x, probeY, column.z);
                    double floor = physics.floorHeight(probe, bands == 0 ? 3.001 : 0,
                        Math.max(0, probeY - column.y + 1.03), Map.of());
                    if (!Double.isFinite(floor) || floor < column.y - 1.03 || floor < goal.y - 1.5) break;
                    var feet = new Vec3d(column.x, floor, column.z);
                    var across = feet.lerp(current.feet(), .5);
                    across = new Vec3d(across.x, Math.max(feet.y, current.feet().y), across.z);
                    if (!physics.inWater(feet, Map.of()) && physics.clear(physics.box(across), Map.of()))
                        add(new Footing(feet, current, current.steps() + 1));
                    probeY = floor - .2;
                }
            }
        }
        return ready;
    }

    private boolean withinBounds(Vec3d column) {
        return column.x >= Math.min(start.x, goal.x) - 12 && column.x <= Math.max(start.x, goal.x) + 12
            && column.z >= Math.min(start.z, goal.z) - 12 && column.z <= Math.max(start.z, goal.z) + 12
            && column.y <= start.y + 3;
    }

    private void add(Footing footing) {
        if (known.putIfAbsent(BlockPos.ofFloored(footing.feet()), footing) == null) queued.add(footing);
    }

    private Footing footing(Vec3d feet) {
        var current = known.get(BlockPos.ofFloored(feet.add(0, .08, 0)));
        return current == null || Math.abs(feet.y - current.feet().y) > .65 ? null : current;
    }

    double remaining(Vec3d feet, double direct) {
        if (!reachesStart) return direct;
        var current = footing(feet);
        return current == null ? direct + 3.8 : .48 * current.steps();
    }

    Vec3d bearingTarget(Vec3d feet) {
        var current = footing(feet);
        if (current == null) return null;
        var next = current.towardGoal();
        if (next == null) return goal;
        Vec3d heading = next.feet().subtract(current.feet()).multiply(1, 0, 1);
        for (int i = 0; i < 2 && next.towardGoal() != null; i++) {
            var farther = next.towardGoal();
            if (farther.feet().subtract(next.feet()).dotProduct(heading) < .9) break;
            next = farther;
        }
        return next.feet();
    }
}
