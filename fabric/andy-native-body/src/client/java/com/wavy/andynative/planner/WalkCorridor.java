package com.wavy.andynative.planner;

import net.minecraft.util.math.BlockPos;

/** Exact horizontal sweep of a 0.6-wide player, with a small clearance margin. */
public final class WalkCorridor {
    private static final double HALF_WIDTH = 0.31;
    public static final double MAX_DISTANCE = 192;
    private WalkCorridor() {}

    public static boolean clear(VoxelRoutePlanner.Terrain terrain, BlockPos from, BlockPos to) {
        return from.getY() == to.getY()
            && terrain.allowsTransition(from, to, VoxelRoutePlanner.Move.WALK)
            && clear(terrain, from.getX() + 0.5, from.getZ() + 0.5, from.getY(), to.getX() + 0.5, to.getZ() + 0.5);
    }

    public static boolean clear(VoxelRoutePlanner.Terrain terrain, double x, double z, int y, double endX, double endZ) {
        if (!Double.isFinite(x) || !Double.isFinite(z) || !Double.isFinite(endX) || !Double.isFinite(endZ)
            || Math.hypot(endX - x, endZ - z) > MAX_DISTANCE) return false;
        int minX = (int) Math.floor(Math.min(x, endX) - HALF_WIDTH);
        int maxX = (int) Math.floor(Math.max(x, endX) + HALF_WIDTH);
        int minZ = (int) Math.floor(Math.min(z, endZ) - HALF_WIDTH);
        int maxZ = (int) Math.floor(Math.max(z, endZ) + HALF_WIDTH);
        for (int bx = minX; bx <= maxX; bx++) for (int bz = minZ; bz <= maxZ; bz++) {
            // Intersect the center segment against each block expanded by the player's half-width.
            // This checks the swept body, not just a center ray or occasional samples.
            if (!intersects(x, z, endX - x, endZ - z,
                bx - HALF_WIDTH, bx + 1 + HALF_WIDTH, bz - HALF_WIDTH, bz + 1 + HALF_WIDTH)) continue;
            BlockPos feet = new BlockPos(bx, y, bz);
            if (!terrain.isPassable(feet) || !terrain.isPassable(feet.up()) || !terrain.hasSupport(feet.down())) return false;
        }
        return true;
    }

    private static boolean intersects(double x, double z, double dx, double dz,
        double minX, double maxX, double minZ, double maxZ) {
        double low = 0, high = 1;
        if (Math.abs(dx) < 1.0e-12) {
            if (x < minX || x > maxX) return false;
        } else {
            double a = (minX - x) / dx, b = (maxX - x) / dx;
            low = Math.max(low, Math.min(a, b)); high = Math.min(high, Math.max(a, b));
        }
        if (Math.abs(dz) < 1.0e-12) {
            if (z < minZ || z > maxZ) return false;
        } else {
            double a = (minZ - z) / dz, b = (maxZ - z) / dz;
            low = Math.max(low, Math.min(a, b)); high = Math.min(high, Math.max(a, b));
        }
        return low <= high;
    }
}
