package com.wavy.andynative.task;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.RaycastContext;

/** One geometric snapshot per tick, independent of current look/pitch and crosshair misses. */
final class NativeUpwardPerception {
    record Snapshot(boolean available, BlockHitResult target, boolean nextJumpBlocked, double supportY) {}

    static Snapshot observe(MinecraftClient client, BlockPos column, double previousSupportY) {
        var player = client.player;
        var world = client.world;
        if (player == null || world == null || !world.isChunkLoaded(column)) {
            return new Snapshot(false, null, false, previousSupportY);
        }
        Box body = player.getBoundingBox();
        double reach = player.getBlockInteractionRange();
        Vec3d eye = player.getEyePos();
        // Uses actual interaction reach and selectable shapes, not the current camera ray.
        BlockHitResult ray = world.raycast(new RaycastContext(eye, eye.add(0, reach, 0),
            RaycastContext.ShapeType.OUTLINE, RaycastContext.FluidHandling.NONE, player));
        BlockHitResult target = ray.getType() == HitResult.Type.BLOCK
            && ray.getBlockPos().getX() == column.getX() && ray.getBlockPos().getZ() == column.getZ()
            && ray.getBlockPos().getY() > player.getBlockPos().getY() ? ray : null;

        List<Box> collisions = new ArrayList<>();
        for (BlockPos pos : BlockPos.iterate((int) Math.floor(body.minX) - 1, (int) Math.floor(body.minY) - 3,
            (int) Math.floor(body.minZ) - 1, (int) Math.floor(body.maxX) + 1,
            (int) Math.ceil(body.maxY + UpwardColumnGeometry.JUMP_RISE) + 1, (int) Math.floor(body.maxZ) + 1)) {
            if (!world.isChunkLoaded(pos)) return new Snapshot(false, null, false, previousSupportY);
            for (Box shape : world.getBlockState(pos).getCollisionShape(world, pos,
                net.minecraft.block.ShapeContext.of(player)).getBoundingBoxes()) collisions.add(shape.offset(pos));
        }
        double support = UpwardColumnGeometry.supportSurface(body, collisions);
        if (!Double.isFinite(support)) support = previousSupportY;
        Box envelope = UpwardColumnGeometry.jumpEnvelope(body, support);
        return new Snapshot(true, target, UpwardColumnGeometry.blocked(envelope, collisions), support);
    }
}
