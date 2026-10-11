package com.wavy.andynative.task;

import java.util.List;
import java.util.Optional;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/** Current-eye acquisition precedes patch ranking and travel for every resource family. */
final class LocalResourceAcquisition {
    record Match(BlockPos resource, Vec3d aim, BlockPos plant) {}
    interface World {
        boolean mineable(BlockPos target);
        Optional<Vec3d> visibleAim(BlockPos target);
        Optional<BlockPos> clearablePlant(BlockPos target);
    }

    static Optional<Match> find(List<BlockPos> candidates, World world) {
        List<BlockPos> mineable = candidates.stream().distinct().filter(world::mineable).toList();
        for (BlockPos resource : mineable) {
            var aim = world.visibleAim(resource);
            if (aim.isPresent()) return Optional.of(new Match(resource, aim.get(), null));
        }
        for (BlockPos resource : mineable) {
            var plant = world.clearablePlant(resource);
            if (plant.isPresent()) return Optional.of(new Match(resource, null, plant.get()));
        }
        return Optional.empty();
    }

    private LocalResourceAcquisition() {}
}
