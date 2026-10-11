package com.wavy.andynative.task;

import com.wavy.andynative.control.AdaptiveTowerLearner.Feedback;
import java.util.ArrayList;
import net.minecraft.block.ShapeContext;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;

/** Active-execution-only motion/support stream; no material choice or ceiling policy. */
final class NativeTowerFeedback {
    static Feedback observe(MinecraftClient client) {
        if (client.player == null || client.world == null) return null;
        var player = client.player; var world = client.world; Box body = player.getBoundingBox();
        var shapes = new ArrayList<Box>();
        for (BlockPos pos : BlockPos.iterate((int) Math.floor(body.minX) - 1, (int) Math.floor(body.minY) - 3,
            (int) Math.floor(body.minZ) - 1, (int) Math.floor(body.maxX) + 1,
            (int) Math.floor(body.minY) + 1, (int) Math.floor(body.maxZ) + 1)) {
            if (!world.isChunkLoaded(pos)) return null;
            for (Box shape : world.getBlockState(pos).getCollisionShape(world, pos,
                ShapeContext.of(player)).getBoundingBoxes()) shapes.add(shape.offset(pos));
        }
        double support = UpwardColumnGeometry.supportSurface(body, shapes);
        if (!Double.isFinite(support)) return null;
        return new Feedback(player.getY(), player.getVelocity().y, player.isOnGround(), support);
    }
}
