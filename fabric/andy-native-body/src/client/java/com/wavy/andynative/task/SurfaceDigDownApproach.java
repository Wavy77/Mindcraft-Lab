package com.wavy.andynative.task;

import java.util.LinkedHashSet;
import java.util.Optional;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Cheap column inspection before run(surface marker) -> the existing digdown muscle. */
final class SurfaceDigDownApproach {
    interface World {
        boolean loaded(BlockPos p);
        boolean hazardous(BlockPos p);
        boolean clear(BlockPos p);
        boolean support(BlockPos p);
        boolean breakable(BlockPos p);
    }

    record Plan(BlockPos surface, BlockPos landing, Set<BlockPos> breaks) {}

    static Optional<Plan> inspect(BlockPos resource, BlockPos surface,
        Set<BlockPos> protectedBlocks, World world) {
        BlockPos landing = resource.up();
        if (surface.getX() != resource.getX() || surface.getZ() != resource.getZ()
            || surface.getY() <= landing.getY() || !world.loaded(surface.up())
            || !world.clear(surface) || !world.clear(surface.up())
            || !world.support(surface.down()) || !world.support(resource)) return Optional.empty();
        Set<BlockPos> breaks = new LinkedHashSet<>();
        for (int y = resource.getY() - 1; y <= surface.getY() + 1; y++) {
            BlockPos p = new BlockPos(resource.getX(), y, resource.getZ());
            // Reject unknown and dangerous shaft walls too: digging must not open adjacent lava.
            for (BlockPos checked : java.util.List.of(p, p.north(), p.south(), p.east(), p.west())) {
                if (!world.loaded(checked) || world.hazardous(checked)) return Optional.empty();
            }
            if (y < landing.getY() || y >= surface.getY()) continue;
            if (!world.clear(p)) {
                if (protectedBlocks.contains(p) || !world.breakable(p)) return Optional.empty();
                breaks.add(p.toImmutable());
            }
        }
        // Air gaps have no maximum depth here; large drops were explicitly requested.
        return Optional.of(new Plan(surface.toImmutable(), landing, Set.copyOf(breaks)));
    }

    private SurfaceDigDownApproach() {}
}
