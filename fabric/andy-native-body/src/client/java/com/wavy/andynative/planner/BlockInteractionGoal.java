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

    /** Cheap final-stance selection using this same interaction geometry after only local body edits.
     * No route search, resource identity check, or intermediate approach goal participates. */
    public static java.util.Optional<PlannerPort.BlockApproach> constructibleStance(
        MinecraftClient client, BlockPos target, java.util.Set<BlockPos> protectedBlocks) {
        if (client.player == null || client.world == null) return java.util.Optional.empty();
        var preserved = new java.util.HashSet<>(protectedBlocks); preserved.add(target);
        var world = new com.wavy.andynative.conceptpath.MinecraftConceptWorld(client);
        var terrain = new VoxelRoutePlanner.Terrain() {
            public boolean isPassable(BlockPos p) { return world.passable(p); }
            public boolean hasSupport(BlockPos p) { return world.support(p); }
            public double breakCost(BlockPos p) {
                return preserved.contains(p) ? Double.POSITIVE_INFINITY : world.breakCost(p);
            }
            public boolean isSwimmable(BlockPos p) {
                return client.world.getFluidState(p).isIn(FluidTags.WATER)
                    && client.world.getBlockState(p).getCollisionShape(client.world,p).isEmpty();
            }
        };
        var geometry = new BlockInteractionGoal(client, List.of(target));
        PlannerPort.BlockApproach best = null;
        double bestCost = Double.POSITIVE_INFINITY;
        for (int dy=-1;dy<=1;dy++) for (int dx=-2;dx<=2;dx++) for (int dz=-2;dz<=2;dz++) {
            BlockPos feet=target.add(dx,dy,dz);
            var removed = new java.util.HashSet<BlockPos>(); double work=0;
            boolean usable=true;
            for (BlockPos cell : List.of(feet,feet.up())) {
                if (terrain.isPassable(cell) || terrain.isSwimmable(cell)) continue;
                double cost=terrain.breakCost(cell);
                if (preserved.contains(cell) || !Double.isFinite(cost)) { usable=false; break; }
                removed.add(cell); work+=cost;
            }
            if (!usable) continue;
            var edits=new VoxelRoutePlanner.Edits(removed,java.util.Set.of());
            var match=geometry.match(feet,VoxelRoutePlanner.projected(terrain,edits),edits);
            if (match==null) continue;
            double cost=work+.15*Math.sqrt(feet.getSquaredDistance(client.player.getBlockPos()));
            if (cost<bestCost) {
                bestCost=cost;
                best=new PlannerPort.BlockApproach(target,feet,match.aim(),match.submerged(),match.swimming(),
                    new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND,List.of(),0,cost,"final_stance_geometry"));
            }
        }
        return java.util.Optional.ofNullable(best);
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
