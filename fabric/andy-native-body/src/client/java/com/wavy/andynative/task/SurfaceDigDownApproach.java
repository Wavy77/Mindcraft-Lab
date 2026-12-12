package com.wavy.andynative.task;

import java.util.LinkedHashSet;
import java.util.Optional;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Cheap column inspection before run(surface marker) -> the existing digdown muscle. */
final class SurfaceDigDownApproach {
    private static final int MAX_IRON_SHAFT_DEPTH = 16;
    private static final int MAX_DIAMOND_SHAFT_DEPTH = 128;
    private static final int MAX_IRON_SHAFT_DROP = 3;

    interface World {
        boolean loaded(BlockPos p);
        boolean hazardous(BlockPos p);
        boolean clear(BlockPos p);
        boolean support(BlockPos p);
        boolean breakable(BlockPos p);
        default boolean wet(BlockPos p) { return false; }
    }

    record Plan(BlockPos surface, BlockPos landing, Set<BlockPos> breaks) {}

    static Optional<Plan> inspect(BlockPos resource, BlockPos surface,
        Set<BlockPos> protectedBlocks, World world) {
        return inspect(resource, surface, protectedBlocks, world, null);
    }

    static Optional<Plan> inspectIron(BlockPos resource, BlockPos surface, Set<BlockPos> protectedBlocks, World world) {
        return inspect(resource, surface, protectedBlocks, world, MAX_IRON_SHAFT_DEPTH);
    }

    static Optional<Plan> inspectDiamond(BlockPos resource, BlockPos surface,
        Set<BlockPos> protectedBlocks, World world) {
        return inspect(resource, surface, protectedBlocks, world, MAX_DIAMOND_SHAFT_DEPTH);
    }

    private static Optional<Plan> inspect(BlockPos resource, BlockPos surface,
        Set<BlockPos> protectedBlocks, World world, Integer maxDryShaftDepth) {
        boolean dryShaft = maxDryShaftDepth != null;
        BlockPos landing = resource.up();
        if (surface.getX() != resource.getX() || surface.getZ() != resource.getZ()
            || surface.getY() <= landing.getY() || !world.loaded(surface.up())
            || !world.clear(surface) || !world.clear(surface.up())
            || !world.support(surface.down()) || !world.support(resource)) return Optional.empty();
        if (dryShaft && (surface.getY() - landing.getY() > maxDryShaftDepth
            || !world.loaded(resource.down()) || !world.support(resource.down()))) return Optional.empty();
        Set<BlockPos> breaks = new LinkedHashSet<>();
        for (int y = resource.getY() - 1; y <= surface.getY() + 1; y++) {
            BlockPos p = new BlockPos(resource.getX(), y, resource.getZ());
            // Reject unknown and dangerous shaft walls too: digging must not open adjacent lava.
            for (BlockPos checked : java.util.List.of(p, p.north(), p.south(), p.east(), p.west())) {
                if (!world.loaded(checked) || world.hazardous(checked) || dryShaft && world.wet(checked))
                    return Optional.empty();
            }
            if (y < landing.getY() || y >= surface.getY()) continue;
            if (!world.clear(p)) {
                if (protectedBlocks.contains(p) || !world.breakable(p)) return Optional.empty();
                breaks.add(p.toImmutable());
            }
        }
        if (dryShaft) {
            int previousFloor = resource.getY();
            for (int y = landing.getY(); y < surface.getY(); y++) {
                if (!breaks.contains(new BlockPos(resource.getX(), y, resource.getZ()))) continue;
                if (y - previousFloor > MAX_IRON_SHAFT_DROP) return Optional.empty();
                previousFloor = y;
            }
        }
        return Optional.of(new Plan(surface.toImmutable(), landing, Set.copyOf(breaks)));
    }

    private SurfaceDigDownApproach() {}
}
