package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class PortalAnchorSelectorTest {
    @Test
    void selectsThirdLavaPinAndLegacyRotationForFourBlockEdgeLine() {
        FakeWorld world = new FakeWorld();
        for (int x = 10; x <= 13; x++) {
            world.lava.add(new BlockPos(x, 63, 20));
            world.solid.add(new BlockPos(x, 63, 19));
        }
        PortalAnchorSelector.Selection selected = PortalAnchorSelector.select(
            world,
            List.of(new BlockPos(10, 63, 20)),
            512
        );
        assertTrue(selected.found());
        assertEquals(new BlockPos(12, 63, 20), selected.pin());
        assertEquals(new BlockPos(12, 63, 19), selected.support());
        assertEquals(90, selected.rotation());
        assertFalse(selected.supportRequired());
        assertFalse(selected.clearanceRequired());
        assertEquals(0, selected.edgeDepth());
    }

    @Test
    void rejectsPoolsWithoutFourConsecutiveSourceBlocks() {
        FakeWorld world = new FakeWorld();
        world.lava.addAll(List.of(
            new BlockPos(0, 63, 0),
            new BlockPos(1, 63, 0),
            new BlockPos(2, 63, 0)
        ));
        PortalAnchorSelector.Selection selected = PortalAnchorSelector.select(
            world,
            List.of(new BlockPos(0, 63, 0)),
            512
        );
        assertFalse(selected.found());
        assertEquals("NO_FOUR_SOURCE_LAVA_LINE", selected.reason());
    }

    @Test
    void keepsFourSourceStripAndRequestsDefaultPinSupportWhenStanceIsMissing() {
        FakeWorld world = new FakeWorld();
        for (int x = 10; x <= 13; x++) {
            world.lava.add(new BlockPos(x, 63, 20));
        }
        PortalAnchorSelector.Selection selected = PortalAnchorSelector.select(
            world,
            List.of(new BlockPos(10, 63, 20)),
            512
        );
        assertTrue(selected.found());
        assertEquals("complete-edge-source-line-needs-local-staging", selected.reason());
        assertEquals(new BlockPos(11, 63, 20), selected.pin());
        assertEquals(new BlockPos(11, 63, 21), selected.support());
        assertTrue(selected.supportRequired());
    }

    @Test
    void emitsEverySlidingFourSourceWindowInsteadOfOnlyTheFirstRunPrefix() {
        FakeWorld world = new FakeWorld();
        for (int x = 10; x <= 15; x++) world.lava.add(new BlockPos(x, 63, 20));

        PortalAnchorSelector.Scan scan = PortalAnchorSelector.scan(
            world,
            List.of(new BlockPos(10, 63, 20)),
            512
        );

        assertEquals(3, scan.geometricWindows());
        assertEquals(6, scan.candidates().size());
        assertTrue(scan.candidates().stream().anyMatch(candidate ->
            candidate.lavaStrip().contains(new BlockPos(15, 63, 20))));
    }

    @Test
    void keepsBlockedBodyColumnAsAConstructibleCandidate() {
        FakeWorld world = new FakeWorld();
        for (int x = 10; x <= 13; x++) world.lava.add(new BlockPos(x, 63, 20));
        BlockPos support = new BlockPos(12, 63, 19);
        world.solid.add(support);
        world.solid.add(support.up());
        world.solid.add(support.up(2));

        PortalAnchorSelector.Scan scan = PortalAnchorSelector.scan(
            world,
            List.of(new BlockPos(10, 63, 20)),
            512
        );
        PortalAnchorSelector.Candidate blocked = scan.candidates().stream()
            .filter(candidate -> candidate.support().equals(support))
            .findFirst()
            .orElseThrow();

        assertFalse(blocked.supportRequired());
        assertTrue(blocked.clearanceRequired());
        assertEquals(0, blocked.edgeDepth());
    }

    @Test
    void sortsCompletePoolEdgesBeforeInwardCandidates() {
        FakeWorld world = new FakeWorld();
        for (int x = 0; x < 4; x++) {
            for (int z = 0; z < 3; z++) world.lava.add(new BlockPos(x, 63, z));
        }

        PortalAnchorSelector.Scan scan = PortalAnchorSelector.scan(
            world,
            List.of(new BlockPos(0, 63, 0)),
            512
        );

        assertEquals(0, scan.candidates().getFirst().edgeDepth());
        assertTrue(scan.candidates().stream().anyMatch(candidate -> candidate.edgeDepth() > 0));
    }

    @Test
    void selectsSurfaceStripBeforeCoveredLowerStrip() {
        FakeWorld world = new FakeWorld();
        for (int x = 0; x < 4; x++) {
            world.lava.add(new BlockPos(x, 63, 0));
            world.lava.add(new BlockPos(x, 64, 0));
        }

        PortalAnchorSelector.Scan scan = PortalAnchorSelector.scan(
            world,
            List.of(new BlockPos(0, 63, 0), new BlockPos(0, 64, 0)),
            512
        );

        assertEquals(64, scan.selectionCandidates().getFirst().pin().getY());
        assertTrue(scan.selectionCandidates().stream().allMatch(PortalAnchorSelector.Candidate::surface));
        assertTrue(scan.candidates().stream().anyMatch(candidate -> !candidate.surface()));
    }

    @Test
    void exposesBuriedPassOnlyWhenNoSurfaceFourStripExists() {
        FakeWorld world = new FakeWorld();
        for (int x = 0; x < 4; x++) {
            world.lava.add(new BlockPos(x, 63, 0));
            world.flowingLava.add(new BlockPos(x, 64, 0));
        }

        PortalAnchorSelector.Scan scan = PortalAnchorSelector.scan(
            world,
            List.of(new BlockPos(0, 63, 0)),
            512
        );

        assertEquals(0, scan.surfaceCandidateSides());
        assertEquals(scan.candidates(), scan.selectionCandidates());
        assertTrue(scan.selectionCandidates().stream().noneMatch(PortalAnchorSelector.Candidate::surface));
    }

    private static final class FakeWorld implements PortalAnchorSelector.WorldView {
        private final Set<BlockPos> lava = new HashSet<>();
        private final Set<BlockPos> flowingLava = new HashSet<>();
        private final Set<BlockPos> solid = new HashSet<>();

        @Override
        public boolean sourceLava(BlockPos position) {
            return lava.contains(position);
        }

        @Override
        public boolean lava(BlockPos position) {
            return lava.contains(position) || flowingLava.contains(position);
        }

        @Override
        public boolean airLike(BlockPos position) {
            return !lava(position) && !solid.contains(position);
        }

        @Override
        public boolean solidSupport(BlockPos position) {
            return solid.contains(position);
        }

        @Override
        public boolean hazard(BlockPos position) {
            return lava(position);
        }
    }
}
