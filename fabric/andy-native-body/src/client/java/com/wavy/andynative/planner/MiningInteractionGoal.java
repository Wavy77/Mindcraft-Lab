package com.wavy.andynative.planner;

import java.util.List;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;

/** Mining capability and work cost layered onto the shared block approach geometry. */
final class MiningInteractionGoal extends BlockInteractionGoal {
    MiningInteractionGoal(MinecraftClient client, List<BlockPos> targets, VoxelRoutePlanner.Terrain tools) {
        this(world(client), targets, tools);
    }

    MiningInteractionGoal(World world, List<BlockPos> targets, VoxelRoutePlanner.Terrain tools) {
        super(world, targets, (target, submerged) -> {
            double miningCost = tools.breakCost(target);
            return miningCost * (submerged ? 5.0 : 1.0) + (submerged ? 40.0 : 0.0);
        });
    }
}
