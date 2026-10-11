package com.wavy.andynative.planner;

import java.util.List;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.util.shape.VoxelShapes;

/** Shared block approach geometry. Resource identity and target tool policy belong to callers. */
public class BlockInteractionGoal implements VoxelRoutePlanner.InteractionGoal {
    private final World world;
    private final List<BlockPos> targets;
    private final TerminalCost terminalCost;
    private final double reach;

    record Match(BlockPos target, Vec3d aim, boolean submerged, boolean swimming, double cost) {}

    interface World {
        double reach();
        double eyeHeight();
        boolean submerged(Vec3d eye);
        net.minecraft.util.shape.VoxelShape shape(BlockPos pos);
        boolean emptyTarget(BlockPos target);
        default boolean visible(Vec3d eye, Vec3d aim, BlockPos target, VoxelRoutePlanner.Edits edits) {
            return visibleInWorld(this, eye, aim, target, edits);
        }
    }

    @FunctionalInterface interface TerminalCost {
        double cost(BlockPos target, boolean submerged);
    }

    BlockInteractionGoal(MinecraftClient client, List<BlockPos> targets) {
        this(world(client), targets);
    }

    BlockInteractionGoal(World world, List<BlockPos> targets) {
        this(world, targets, (target, submerged) -> 0.0);
    }

    BlockInteractionGoal(World world, List<BlockPos> targets, TerminalCost terminalCost) {
        this.world = world;
        this.targets = List.copyOf(targets);
        this.terminalCost = terminalCost;
        this.reach = world.reach();
    }

    static World world(MinecraftClient client) {
        return new World() {
            public double reach() { return client.player.getBlockInteractionRange(); }
            public double eyeHeight() { return client.player.getStandingEyeHeight(); }
            public boolean submerged(Vec3d eye) {
                BlockPos cell = BlockPos.ofFloored(eye);
                var fluid = client.world.getFluidState(cell);
                return fluid.isIn(FluidTags.WATER)
                    && eye.y < cell.getY() + fluid.getHeight(client.world, cell);
            }
            public net.minecraft.util.shape.VoxelShape shape(BlockPos pos) {
                return client.world.getBlockState(pos).getOutlineShape(client.world, pos);
            }
            public boolean emptyTarget(BlockPos target) { return client.world.getBlockState(target).isAir(); }
        };
    }

    /** Verify the actual eye after travel using the same approach geometry. */
    public static java.util.Optional<Vec3d> currentAim(MinecraftClient client, BlockPos target) {
        if (client.player == null || client.world == null) return java.util.Optional.empty();
        World world = world(client);
        Vec3d eye = client.player.getEyePos();
        return aimPoints(target).stream().filter(aim -> eye.distanceTo(aim) <= world.reach()
            && world.visible(eye, aim, target, VoxelRoutePlanner.Edits.NONE)).findFirst();
    }

    private static List<Vec3d> aimPoints(BlockPos target) {
        return List.of(Vec3d.ofCenter(target),
            Vec3d.ofCenter(target).add(0, 0.45, 0), Vec3d.ofCenter(target).add(0, -0.45, 0),
            Vec3d.ofCenter(target).add(0.45, 0, 0), Vec3d.ofCenter(target).add(-0.45, 0, 0),
            Vec3d.ofCenter(target).add(0, 0, 0.45), Vec3d.ofCenter(target).add(0, 0, -0.45));
    }

    @Override public double lowerBound(BlockPos feet) {
        double distance = Double.POSITIVE_INFINITY;
        for (BlockPos target : targets) distance = Math.min(distance, Math.sqrt(feet.getSquaredDistance(target)));
        // Deliberately conservative for jumps, drops, and eye-height offsets.
        return Math.max(0.0, distance - reach - 2.0) * 0.15;
    }

    @Override public double cost(BlockPos feet, VoxelRoutePlanner.Terrain terrain, VoxelRoutePlanner.Edits edits) {
        Match match = match(feet, terrain, edits);
        return match == null ? Double.POSITIVE_INFINITY : match.cost();
    }

    Match match(BlockPos feet, VoxelRoutePlanner.Terrain terrain, VoxelRoutePlanner.Edits edits) {
        boolean feetOpen = terrain.isPassable(feet) || terrain.isSwimmable(feet);
        boolean headOpen = terrain.isPassable(feet.up()) || terrain.isSwimmable(feet.up());
        if (!feetOpen || !terrain.hasSupport(feet.down())) return null;
        boolean swimming = !headOpen && terrain.isSwimmable(feet);
        if (!headOpen && !swimming) return null;
        Vec3d eye = Vec3d.ofBottomCenter(feet).add(0, swimming ? 0.4 : world.eyeHeight(), 0);
        boolean submerged = !edits.removed().contains(BlockPos.ofFloored(eye)) && world.submerged(eye);
        Match best = null;
        for (BlockPos target : targets) {
            if (edits.removed().contains(target) || edits.placed().contains(target)) continue;
            if (eye.squaredDistanceTo(Vec3d.ofCenter(target)) > (reach + 0.9) * (reach + 0.9)) continue;
            double targetCost = terminalCost.cost(target, submerged);
            if (!Double.isFinite(targetCost)) continue;
            for (Vec3d aim : aimPoints(target)) {
                if (eye.distanceTo(aim) > reach || !world.visible(eye, aim, target, edits)) continue;
                double cost = targetCost;
                if (best == null || cost < best.cost()) best = new Match(target, aim, submerged, swimming, cost);
                break;
            }
        }
        return best;
    }

    private static boolean visibleInWorld(World world, Vec3d eye, Vec3d aim, BlockPos target, VoxelRoutePlanner.Edits edits) {
        double first = Double.POSITIVE_INFINITY;
        BlockPos hitBlock = null;
        BlockPos min = BlockPos.ofFloored(Math.min(eye.x, aim.x), Math.min(eye.y, aim.y), Math.min(eye.z, aim.z));
        BlockPos max = BlockPos.ofFloored(Math.max(eye.x, aim.x), Math.max(eye.y, aim.y), Math.max(eye.z, aim.z));
        for (BlockPos pos : BlockPos.iterate(min, max)) {
            if (edits.removed().contains(pos)) continue;
            var shape = edits.placed().contains(pos) ? VoxelShapes.fullCube()
                : world.shape(pos);
            var hit = shape.raycast(eye, aim, pos);
            if (hit == null) continue;
            double distance = eye.squaredDistanceTo(hit.getPos());
            if (distance < first) {
                first = distance;
                hitBlock = pos.toImmutable();
            }
        }
        // An empty target is a location to approach; the ray must reach that location unobstructed.
        return target.equals(hitBlock) || hitBlock == null && world.emptyTarget(target);
    }
}
