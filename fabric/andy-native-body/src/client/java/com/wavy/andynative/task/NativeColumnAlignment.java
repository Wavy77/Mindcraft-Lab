package com.wavy.andynative.task;

import com.wavy.andynative.control.NativeLookController;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;

public final class NativeColumnAlignment {
    private static final double EDGE_CLEARANCE = 0.08;
    private static final double YAW_TOLERANCE = 10.0;

    private NativeColumnAlignment() {}

    public static Result observe(MinecraftClient client, BlockPos column, boolean latched, boolean upward) {
        return observe(client, column, latched, upward, NativeLookController.MAX_PITCH_DEGREES_PER_TICK);
    }

    static Result observe(MinecraftClient client, BlockPos column, boolean latched, boolean upward,
                          double maxVerticalPitchDegreesPerTick) {
        Box box = client.player.getBoundingBox();
        boolean centered = centered(box, column);
        double centerX = column.getX() + 0.5;
        double centerZ = column.getZ() + 0.5;
        double dx = centerX - (box.minX + box.maxX) * 0.5;
        double dz = centerZ - (box.minZ + box.maxZ) * 0.5;
        double yawError = NativeLookController.shortestYawError(
            Math.toDegrees(Math.atan2(-dx, dz)), client.player.getYaw());
        boolean move = !latched && !centered && Math.abs(yawError) <= YAW_TOLERANCE;
        NativeLookController.Aim vertical = NativeLookController.aimAt(client, new Vec3d(
            client.player.getX(),
            client.player.getEyeY() + (upward ? 1.0 : -1.0),
            client.player.getZ()
        ), maxVerticalPitchDegreesPerTick);
        NativeLookController.Aim center = NativeLookController.aimAt(client,
            new Vec3d(centerX, client.player.getEyeY(), centerZ));
        return new Result(centered, move, !latched && !centered ? center : vertical, vertical);
    }

    public static boolean centered(Box box, BlockPos column) {
        return box.minX >= column.getX() + EDGE_CLEARANCE
            && box.maxX <= column.getX() + 1.0 - EDGE_CLEARANCE
            && box.minZ >= column.getZ() + EDGE_CLEARANCE
            && box.maxZ <= column.getZ() + 1.0 - EDGE_CLEARANCE;
    }

    public record Result(boolean centered, boolean moveTowardCenter,
                  NativeLookController.Aim aim, NativeLookController.Aim verticalAim) {}
}
