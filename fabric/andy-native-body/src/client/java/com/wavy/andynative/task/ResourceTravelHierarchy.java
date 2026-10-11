package com.wavy.andynative.task;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.util.math.BlockPos;

/**
 * Shared geometry used by resource travel: first seek a broad dry marker
 * above the target, then admit only safe adjacent excavation steps.
 */
final class ResourceTravelHierarchy {
    private ResourceTravelHierarchy() {}

    static List<BlockPos> stagingCandidates(MinecraftClient client, BlockPos target) {
        BlockPos origin = com.wavy.andynative.planner.NativeMotorPlanner.playerFeet(client);
        List<BlockPos> result = new ArrayList<>();
        int maximumY = Math.max(origin.getY() + 12, target.getY() + 3);
        int minimumY = target.getY() + 2;
        for (int radius = 0; radius <= 2; radius++) {
            for (int dx = -radius; dx <= radius; dx++) {
                for (int dz = -radius; dz <= radius; dz++) {
                    if (Math.max(Math.abs(dx), Math.abs(dz)) != radius) continue;
                    int x = target.getX() + dx;
                    int z = target.getZ() + dz;
                    for (int y = maximumY; y >= minimumY; y--) {
                        BlockPos feet = new BlockPos(x, y, z);
                        if (isDryStandable(client, feet)) {
                            result.add(feet.toImmutable());
                            break;
                        }
                    }
                }
            }
        }
        if (result.isEmpty() && isDryStandable(client, origin)) result.add(origin.toImmutable());
        return List.copyOf(result);
    }

    static boolean safeExcavationStep(
        MinecraftClient client,
        BlockPos feet,
        Set<BlockPos> protectedBlocks
    ) {
        if (!client.world.isChunkLoaded(feet)) return false;
        if (protectedBlocks.contains(feet) || protectedBlocks.contains(feet.up())) return false;
        for (BlockPos checked : List.of(feet.down(), feet, feet.up(), feet.up(2))) {
            if (client.world.getFluidState(checked).isIn(FluidTags.LAVA)) return false;
        }
        return true;
    }

    /** Select one local macro endpoint; shared by mining, water, and support work. */
    static BlockPos nextExcavationStep(
        MinecraftClient client,
        BlockPos feet,
        BlockPos target,
        int sequence,
        BlockPos queued,
        Set<BlockPos> rejected,
        Set<BlockPos> protectedBlocks
    ) {
        LinkedHashSet<BlockPos> candidates = new LinkedHashSet<>();
        if (queued != null) candidates.add(queued);
        candidates.addAll(ReactiveExcavationPlanner.candidates(feet, target, sequence));
        return candidates.stream()
            .filter(candidate -> !candidate.equals(feet))
            .filter(candidate -> !rejected.contains(candidate))
            .filter(candidate -> safeExcavationStep(client, candidate, protectedBlocks))
            .findFirst().map(BlockPos::toImmutable).orElse(null);
    }

    static BlockPos continuationAfter(
        BlockPos next,
        BlockPos target,
        int sequence,
        Set<BlockPos> protectedBlocks
    ) {
        if (next == null) return null;
        return ReactiveExcavationPlanner.candidates(next, target, sequence + 1).stream()
            .filter(candidate -> !protectedBlocks.contains(candidate))
            .findFirst().map(BlockPos::toImmutable).orElse(null);
    }

    private static boolean isDryStandable(MinecraftClient client, BlockPos feet) {
        if (!client.world.isChunkLoaded(feet)) return false;
        var feetState = client.world.getBlockState(feet);
        var headState = client.world.getBlockState(feet.up());
        var support = client.world.getBlockState(feet.down());
        return feetState.getFluidState().isEmpty()
            && headState.getFluidState().isEmpty()
            && feetState.getCollisionShape(client.world, feet).isEmpty()
            && headState.getCollisionShape(client.world, feet.up()).isEmpty()
            && support.getFluidState().isEmpty()
            && !support.getCollisionShape(client.world, feet.down()).isEmpty();
    }
}
