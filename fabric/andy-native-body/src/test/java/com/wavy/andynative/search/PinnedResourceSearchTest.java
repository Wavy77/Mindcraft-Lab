package com.wavy.andynative.search;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.task.ResourceApproachTarget;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class PinnedResourceSearchTest {
    private static final BlockPos ORIGIN = new BlockPos(0, 64, 0), PIN = new BlockPos(3, 64, 0);
    private static final class World implements BlockSearch.WorldView {
        final Map<BlockPos, BlockSearch.Observation> blocks = new HashMap<>();
        int enriched;
        void ore(BlockPos p) { blocks.put(p, new BlockSearch.Observation(p, "iron_ore", false, "iron", "", false, 0, 0, 6, 6, 0)); }
        public boolean isLoaded(BlockPos p) { return true; }
        public BlockSearch.Observation observe(BlockPos p) { return blocks.get(p); }
        public BlockSearch.Observation enrich(BlockSearch.Observation observation) { enriched++; return observation; }
    }
    private static BlockSearch.Result run(BlockSearchEngine.Job job) {
        for (int i = 0; i < 200; i++) { var result = job.step(); if (result != null) return result; }
        throw new AssertionError("Search did not finish");
    }

    @Test void pinnedDiscoveryReusesNormalEnrichmentAndPatchMetadataButKeepsExactTarget() {
        var target = BlockSearch.Target.of("iron", Set.of("iron_ore"));
        var options = BlockSearch.Options.defaults().withRadius(6);
        World pinnedWorld = new World(), normalWorld = new World();
        for (World world : List.of(pinnedWorld, normalWorld)) {
            world.ore(PIN); world.ore(PIN.east()); world.ore(PIN.up());
        }
        var pinned = run(new BlockSearchEngine.Job(target, new BlockSearch.Context(pinnedWorld, ORIGIN), options, PIN));
        var normal = run(new BlockSearchEngine.Job(target, new BlockSearch.Context(normalWorld, ORIGIN), options));
        assertEquals(normal.rankedReservoir(), pinned.rankedReservoir());
        assertEquals(normal.patches(), pinned.patches());
        assertEquals(3, pinnedWorld.enriched);
        var selected = new ResourceApproachTarget(PIN, "iron_ore", "getto").pin(pinned.rankedReservoir());
        assertEquals(1, selected.size()); assertEquals(PIN, selected.getFirst().coord());
        assertEquals(3, pinned.patches().getFirst().members().size());
    }

    @Test void aLoadedSuppliedCoordinateDoesNotRequireRediscoveryInsideTheScanRadius() {
        World world = new World(); BlockPos distant = new BlockPos(60, 64, 0); world.ore(distant);
        var result = run(new BlockSearchEngine.Job(BlockSearch.Target.of("iron", Set.of("iron_ore")),
            new BlockSearch.Context(world, ORIGIN), BlockSearch.Options.defaults(), distant));
        assertEquals("found", result.status()); assertEquals(distant, result.rankedReservoir().getFirst().coord());
        assertEquals(60, result.rankedReservoir().getFirst().distance(), 1.0e-8);
    }

    @Test void anInteriorPinnedResourceIsNotSilentlyReplacedByItsFrontier() {
        World world = new World();
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) world.ore(PIN.add(x, y, z));
        var result = run(new BlockSearchEngine.Job(BlockSearch.Target.of("iron", Set.of("iron_ore")),
            new BlockSearch.Context(world, ORIGIN), BlockSearch.Options.defaults(), PIN));
        var candidate = new ResourceApproachTarget(PIN, "iron_ore", "gettownodes").pin(result.rankedReservoir()).getFirst();
        assertEquals("false", candidate.metadata().get("patch_frontier"));
        assertEquals(PIN, candidate.coord());
    }

    @Test void aMissingPinnedBlockCannotFallBackToAnUnrelatedOre() {
        World world = new World(); world.ore(new BlockPos(1, 64, 0));
        var result = run(new BlockSearchEngine.Job(BlockSearch.Target.of("iron", Set.of("iron_ore")),
            new BlockSearch.Context(world, ORIGIN), BlockSearch.Options.defaults(), PIN));
        assertEquals("not_found_local", result.status()); assertTrue(result.rankedReservoir().isEmpty());
    }
}
