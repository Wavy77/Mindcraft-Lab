package com.wavy.andynative.planner;

import static org.junit.jupiter.api.Assertions.*;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class WalkRouteRefinerTest {
    static final class Flat implements VoxelRoutePlanner.Terrain {
        final Set<BlockPos> blocked = new HashSet<>(), holes = new HashSet<>();
        public boolean isPassable(BlockPos p) { return p.getY() >= 64 && !blocked.contains(p); }
        public boolean hasSupport(BlockPos p) { return p.getY() == 63 && !holes.contains(p); }
        public double breakCost(BlockPos p) { return Double.POSITIVE_INFINITY; }
        public boolean allowSprintJump() { return false; }
    }

    @Test void openGroundAtAnArbitraryAngleProducesExactlyTwoExecutionNodes() {
        Flat terrain = new Flat();
        BlockPos from = new BlockPos(0, 64, 0), to = new BlockPos(12, 64, 5);
        var raw = VoxelRoutePlanner.findRoute(terrain, from, to);
        assertTrue(raw.found()); assertTrue(raw.steps().size() > 2);
        var refined = WalkRouteRefiner.refine(terrain, raw);
        assertEquals(2, refined.steps().size());
        assertEquals(from, refined.steps().getFirst().feet()); assertEquals(to, refined.steps().getLast().feet());
        assertEquals(13, refined.cost(), 1.0e-8);
        assertEquals(raw.expanded(), refined.expanded());
        var graph = RouteVisualization.found(refined, refined.steps().size());
        assertEquals(2, graph.getAsJsonArray("nodes").size()); assertEquals(1, graph.getAsJsonArray("edges").size());
    }

    @Test void wallRequiresATurnInsteadOfADecorativeLineThroughIt() {
        Flat terrain = new Flat();
        for (int z = -2; z <= 2; z++) { terrain.blocked.add(new BlockPos(3, 64, z)); terrain.blocked.add(new BlockPos(3, 65, z)); }
        BlockPos from = new BlockPos(0, 64, 0), to = new BlockPos(6, 64, 0);
        assertFalse(WalkCorridor.clear(terrain, from, to));
        var refined = WalkRouteRefiner.refine(terrain, VoxelRoutePlanner.findRoute(terrain, from, to));
        assertTrue(refined.found()); assertTrue(refined.steps().size() > 2);
        for (int i = 1; i < refined.steps().size(); i++) {
            assertTrue(WalkCorridor.clear(terrain, refined.steps().get(i - 1).feet(), refined.steps().get(i).feet()));
        }
    }

    @Test void sweepChecksBodyWidthHeadroomAndSupportAlongTheEntireLine() {
        Flat terrain = new Flat();
        BlockPos from = new BlockPos(0, 64, 0), to = new BlockPos(10, 64, 3);
        assertTrue(WalkCorridor.clear(terrain, from, to));
        // At x=1.7 the center lies below z=0.9, but Andy's body overlaps the adjacent cell.
        BlockPos side = new BlockPos(1, 64, 1);
        terrain.blocked.add(side); assertFalse(WalkCorridor.clear(terrain, from, to));
        terrain.blocked.clear(); terrain.blocked.add(side.up()); assertFalse(WalkCorridor.clear(terrain, from, to));
        terrain.blocked.clear(); terrain.holes.add(new BlockPos(5, 63, 1)); assertFalse(WalkCorridor.clear(terrain, from, to));
        assertFalse(WalkCorridor.clear(new Flat(), from, to.up()));
    }

    @Test void preservesMotorChangesAndDoesNotPredictShortcutsAfterExcavation() {
        var from = new BlockPos(0, 64, 0);
        var dig = new VoxelRoutePlanner.RouteStep(from.east().down(), VoxelRoutePlanner.Move.DIG_DOWN, List.of(from.east().down()), List.of());
        var steps = List.of(new VoxelRoutePlanner.RouteStep(from, VoxelRoutePlanner.Move.START, List.of(), List.of()),
            dig, new VoxelRoutePlanner.RouteStep(from.east(2).down(), VoxelRoutePlanner.Move.WALK, List.of(), List.of()),
            new VoxelRoutePlanner.RouteStep(from.east(3).down(), VoxelRoutePlanner.Move.WALK, List.of(), List.of()));
        var raw = new VoxelRoutePlanner.Result(VoxelRoutePlanner.Status.FOUND, steps, 20, 9, "found");
        var refined = WalkRouteRefiner.refine(new Flat(), raw);
        assertEquals(steps, refined.steps());
        assertEquals(2, VoxelRoutePlanner.executablePrefix(refined.steps()).size());
    }

    @Test void offCenterStartCannotUseAShortcutThatClipsAdjacentTerrain() {
        Flat terrain = new Flat(); terrain.blocked.add(new BlockPos(-1, 64, 0));
        assertTrue(WalkCorridor.clear(terrain, new BlockPos(0, 64, 0), new BlockPos(6, 64, 2)));
        assertFalse(WalkCorridor.clear(terrain, 0.1, 0.5, 64, 6.5, 2.5));
    }

    @Test void directConnectionDoesNotNeedGridSearchAndRejectsGaps() {
        Flat terrain = new Flat();
        BlockPos from = new BlockPos(0, 64, 0), to = new BlockPos(12, 64, 5);
        var result = WalkRouteRefiner.direct(terrain, from, to, 0.5, 0.5).orElseThrow();
        assertEquals(2, result.steps().size()); assertEquals(0, result.expanded());
        assertEquals(1, WalkRouteRefiner.direct(terrain, from, from, 0.5, 0.5).orElseThrow().steps().size());
        terrain.holes.add(new BlockPos(6, 63, 2));
        assertTrue(WalkRouteRefiner.direct(terrain, from, to, 0.5, 0.5).isEmpty());
    }
}
