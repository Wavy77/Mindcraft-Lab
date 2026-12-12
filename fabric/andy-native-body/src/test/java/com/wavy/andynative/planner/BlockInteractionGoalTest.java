package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.*;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import net.minecraft.util.shape.VoxelShape;
import net.minecraft.util.shape.VoxelShapes;
import org.junit.jupiter.api.Test;

final class BlockInteractionGoalTest {
    @Test void crouchingPortalRayNeedsADifferentLocalPoseThanStandingRay() {
        Surface world=new Surface(); world.solids.clear();
        BlockPos attachment=new BlockPos(1048,72,959), support=new BlockPos(1048,73,960);
        world.solids.add(attachment); world.solids.add(support);
        Vec3d aim=new Vec3d(1048.999,72.5,959.5);
        assertTrue(world.visible(new Vec3d(1048.5,75.62,960.5),aim,attachment,VoxelRoutePlanner.Edits.NONE));
        assertFalse(world.visible(new Vec3d(1048.5,75.27,960.5),aim,attachment,VoxelRoutePlanner.Edits.NONE));
        assertTrue(world.visible(new Vec3d(1048.5,75.27,960.31),aim,attachment,VoxelRoutePlanner.Edits.NONE));
    }
    private static final BlockPos IRON = new BlockPos(4, 62, 1);
    private static final BlockPos START = new BlockPos(-2, 63, 1);

    private static final class Surface implements BlockInteractionGoal.World, VoxelRoutePlanner.Terrain {
        final Set<BlockPos> solids = new HashSet<>();
        boolean underwater;
        double targetMiningCost = Double.POSITIVE_INFINITY;
        Surface() {
            for (int x = -2; x <= 9; x++) for (int z = -2; z <= 4; z++) solids.add(new BlockPos(x, 62, z));
        }
        public double reach() { return 4.5; }
        public double eyeHeight() { return 1.62; }
        public boolean submerged(Vec3d eye) { return underwater; }
        public VoxelShape shape(BlockPos pos) { return solids.contains(pos) ? VoxelShapes.fullCube() : VoxelShapes.empty(); }
        public boolean emptyTarget(BlockPos target) { return !solids.contains(target); }
        public boolean isPassable(BlockPos pos) { return !solids.contains(pos); }
        public boolean hasSupport(BlockPos pos) { return solids.contains(pos); }
        public double breakCost(BlockPos pos) { return pos.equals(IRON) ? targetMiningCost : Double.POSITIVE_INFINITY; }
    }

    private static VoxelRoutePlanner.Result search(Surface world, BlockPos target, BlockInteractionGoal goal) {
        return VoxelRoutePlanner.startSearch(world, START, List.of(target), 1000, 12, 5, goal)
            .advance(1000, Long.MAX_VALUE);
    }

    @Test void exposedIronApproachFindsRouteWithoutPickaxeWhileMiningStillRejectsIt() {
        Surface world = new Surface();
        var approach = search(world, IRON, new BlockInteractionGoal(world, List.of(IRON)));
        assertTrue(approach.found(), approach.reason());
        assertTrue(approach.steps().getLast().feet().getX() > START.getX());
        assertTrue(approach.steps().stream().allMatch(step -> step.blocksToBreak().isEmpty()));
        var mining = search(world, IRON, new MiningInteractionGoal(world, List.of(IRON), world));
        assertEquals(VoxelRoutePlanner.Status.NO_ROUTE, mining.status());
        assertTrue(mining.expanded() > 0);
    }

    @Test void emptyLocationAndOrdinarySolidBlockUseTheSameGeometry() {
        Surface world = new Surface();
        BlockPos air = IRON.up();
        assertTrue(search(world, air, new BlockInteractionGoal(world, List.of(air))).found());
        // The geometry has no identifier/family input; any full block at IRON follows the same route.
        assertTrue(search(world, IRON, new BlockInteractionGoal(world, List.of(IRON))).found());
    }

    @Test void toolAvailablePreservesMiningCostAndUnderwaterPenalty() {
        Surface world = new Surface();
        world.targetMiningCost = 6;
        var goal = new MiningInteractionGoal(world, List.of(IRON), world);
        BlockPos feet = IRON.up().east();
        assertEquals(6, goal.cost(feet, world, VoxelRoutePlanner.Edits.NONE));
        world.underwater = true;
        assertEquals(70, goal.cost(feet, world, VoxelRoutePlanner.Edits.NONE));
        assertEquals(0, new BlockInteractionGoal(world, List.of(IRON)).cost(feet, world, VoxelRoutePlanner.Edits.NONE));
    }

    @Test void geometryStillRequiresSupportReachAndBodySpace() {
        Surface world = new Surface();
        var goal = new BlockInteractionGoal(world, List.of(IRON));
        assertEquals(Double.POSITIVE_INFINITY, goal.cost(IRON.up(10), world, VoxelRoutePlanner.Edits.NONE));
        BlockPos feet = IRON.up().east();
        world.solids.remove(feet.down());
        assertEquals(Double.POSITIVE_INFINITY, goal.cost(feet, world, VoxelRoutePlanner.Edits.NONE));
        world.solids.add(feet.down()); world.solids.add(feet.up());
        assertEquals(Double.POSITIVE_INFINITY, goal.cost(feet, world, VoxelRoutePlanner.Edits.NONE));
    }

    @Test void projectedVisibilityUsesRouteEditsAndKeepsTheTargetIntact() {
        Surface world = new Surface();
        BlockPos eyeFeet = new BlockPos(2, 63, 1);
        BlockPos wall = new BlockPos(3, 63, 1);
        world.solids.add(wall); world.solids.add(wall.up());
        var goal = new BlockInteractionGoal(world, List.of(IRON));
        assertEquals(Double.POSITIVE_INFINITY, goal.cost(eyeFeet, world, VoxelRoutePlanner.Edits.NONE));
        var removed = new VoxelRoutePlanner.Edits(Set.of(wall, wall.up()), Set.of());
        assertEquals(0, goal.cost(eyeFeet, VoxelRoutePlanner.projected(world, removed), removed));
        var removedTarget = new VoxelRoutePlanner.Edits(Set.of(wall, wall.up(), IRON), Set.of());
        assertEquals(Double.POSITIVE_INFINITY, goal.cost(eyeFeet, VoxelRoutePlanner.projected(world, removedTarget), removedTarget));
    }
}
