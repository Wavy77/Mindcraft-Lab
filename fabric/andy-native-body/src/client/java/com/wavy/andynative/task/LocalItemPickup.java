package com.wavy.andynative.task;

import com.wavy.andynative.control.*;
import com.wavy.andynative.planner.*;
import net.minecraft.client.MinecraftClient;
import net.minecraft.entity.ItemEntity;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/** Short live-entity pursuit before route planning. Inventory verification stays with the caller. */
final class LocalItemPickup {
    private boolean started, exhausted;
    private long startedAt, progressAt;
    private double bestDistance;

    void reset() { started = exhausted = false; startedAt = progressAt = 0; bestDistance = Double.POSITIVE_INFINITY; }
    void pause(long elapsed) { if (started) { startedAt += elapsed; progressAt += elapsed; } }

    boolean tick(MinecraftClient client, ItemEntity item, PlannerPort planner, MotorIntentBus bus, long now) {
        if (exhausted) return false;
        Vec3d position = item.getEntityPos();
        double dx = position.x - client.player.getX(), dz = position.z - client.player.getZ();
        double distance = Math.hypot(dx, dz);
        if (!eligible(distance, position.y - client.player.getY(), client.player.isOnGround())
            || (started && (now - startedAt > 3_000_000_000L || now - progressAt > 1_500_000_000L)))
            return fallback(bus);

        // Approach the live item far enough to make pickup contact; don't require occupying its voxel.
        var terrain = new VoxelRoutePlanner.Terrain() {
            public boolean isPassable(BlockPos p) {
                return client.world.isChunkLoaded(p) && client.world.getBlockState(p).getFluidState().isEmpty()
                    && !BlockSupportChecks.classify(client, p).hazardous()
                    && client.world.getBlockState(p).getCollisionShape(client.world, p).isEmpty();
            }
            public boolean hasSupport(BlockPos p) {
                return client.world.isChunkLoaded(p) && BlockSupportChecks.isSafeSolidSupport(client, p)
                    && net.minecraft.block.Block.isShapeFullCube(client.world.getBlockState(p).getCollisionShape(client.world, p));
            }
            public double breakCost(BlockPos p) { return Double.POSITIVE_INFINITY; }
        };
        if (!clearApproach(terrain, client.player.getEntityPos(), position)) return fallback(bus);
        if (!started) {
            started = true; startedAt = progressAt = now; bestDistance = distance;
            planner.cancel("direct_item_pickup_owns_motion");
        }
        if (distance < bestDistance - 0.03) { bestDistance = distance; progressAt = now; }
        var aim = NativeLookController.aimAt(client, new Vec3d(position.x, client.player.getEyeY(), position.z));
        boolean forward = distance > 0.4 && Math.abs(aim.yawError()) <= 10;
        bus.submit(MotorSource.AUTONOMOUS, new MotorSnapshot(forward, false, false, false, false,
            forward && distance > 2, false, false, false, -1,
            distance > 0.4 ? aim.mouseDx() : 0, 0), now);
        return true;
    }

    static boolean eligible(double horizontal, double vertical, boolean grounded) {
        return grounded && horizontal <= 4 && Math.abs(vertical) <= 0.6;
    }
    static boolean clearApproach(VoxelRoutePlanner.Terrain terrain, Vec3d player, Vec3d item) {
        double dx = item.x - player.x, dz = item.z - player.z, distance = Math.hypot(dx, dz);
        double fraction = distance <= .4 ? 0 : Math.min(1, (distance - .4) / distance);
        return WalkCorridor.clear(terrain, player.x, player.z, (int) Math.floor(player.y),
            player.x + dx * fraction, player.z + dz * fraction);
    }
    private boolean fallback(MotorIntentBus bus) {
        exhausted = true;
        if (started) bus.release(MotorSource.AUTONOMOUS);
        return false;
    }
}
