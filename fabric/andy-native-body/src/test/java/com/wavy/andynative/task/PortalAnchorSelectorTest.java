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
        assertEquals(90, selected.rotation());
        assertFalse(selected.fallback());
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

    private static final class FakeWorld implements PortalAnchorSelector.WorldView {
        private final Set<BlockPos> lava = new HashSet<>();
        private final Set<BlockPos> solid = new HashSet<>();

        @Override
        public boolean sourceLava(BlockPos position) {
            return lava.contains(position);
        }

        @Override
        public boolean airLike(BlockPos position) {
            return !lava.contains(position) && !solid.contains(position);
        }

        @Override
        public boolean solidSupport(BlockPos position) {
            return solid.contains(position);
        }

        @Override
        public boolean hazard(BlockPos position) {
            return lava.contains(position);
        }
    }
}
