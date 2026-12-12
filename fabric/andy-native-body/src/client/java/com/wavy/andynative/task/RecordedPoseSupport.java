package com.wavy.andynative.task;

import java.util.List;
import java.util.Optional;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Vec3d;

/** Resolves support under the whole recorded footprint; the center's floor cell is only a hint. */
public final class RecordedPoseSupport {
    private static final double HALF_WIDTH = .30, EPSILON = 1e-7, HEIGHT_TOLERANCE = .02;
    public interface Field {
        boolean known(BlockPos p);
        boolean fluid(BlockPos p);
        /** Collision boxes in world coordinates. */
        List<Box> collision(BlockPos p);
    }
    private RecordedPoseSupport() {}
    public static Optional<BlockPos> resolve(Field world, Vec3d position, BlockPos hint) {
        if (position == null) return Optional.empty();
        if (hint != null && overlap(world, position, hint) > EPSILON) return Optional.of(hint.toImmutable());
        int y = (int) Math.floor(position.y - .01);
        BlockPos best = null; double area = EPSILON;
        for (int x = (int) Math.floor(position.x - HALF_WIDTH + EPSILON);
            x <= (int) Math.floor(position.x + HALF_WIDTH - EPSILON); x++) {
            for (int z = (int) Math.floor(position.z - HALF_WIDTH + EPSILON);
                z <= (int) Math.floor(position.z + HALF_WIDTH - EPSILON); z++) {
                BlockPos candidate = new BlockPos(x, y, z);
                double candidateArea = overlap(world, position, candidate);
                if (candidateArea > area) { best = candidate; area = candidateArea; }
            }
        }
        return Optional.ofNullable(best);
    }
    private static double overlap(Field world, Vec3d p, BlockPos block) {
        if (!world.known(block) || world.fluid(block)) return 0;
        double area = 0;
        for (Box box : world.collision(block)) {
            if (Math.abs(box.maxY - p.y) > HEIGHT_TOLERANCE) continue;
            double x = Math.min(p.x + HALF_WIDTH, box.maxX) - Math.max(p.x - HALF_WIDTH, box.minX);
            double z = Math.min(p.z + HALF_WIDTH, box.maxZ) - Math.max(p.z - HALF_WIDTH, box.minZ);
            if (x > EPSILON && z > EPSILON) area += x * z;
        }
        return area;
    }
}
