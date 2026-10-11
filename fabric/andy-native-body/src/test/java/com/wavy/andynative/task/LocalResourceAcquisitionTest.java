package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;
import org.junit.jupiter.api.Test;

final class LocalResourceAcquisitionTest {
    private static final BlockPos HIDDEN = new BlockPos(968, 63, 1216);
    private static final BlockPos VISIBLE = new BlockPos(979, 64, 1260);
    private static final BlockPos VINE = HIDDEN.up();

    @Test void visibleResourceWinsBeforeClearingARankedHiddenResource() {
        Fake world = new Fake(Set.of(HIDDEN, VISIBLE), Set.of(VISIBLE), Map.of(HIDDEN, VINE));
        var match = LocalResourceAcquisition.find(List.of(HIDDEN, VISIBLE), world).orElseThrow();
        assertEquals(VISIBLE, match.resource());
        assertEquals(Vec3d.ofCenter(VISIBLE), match.aim());
        assertNull(match.plant());
        assertTrue(world.plantQueries.isEmpty());
    }

    @Test void aVineIsClearedWithoutReplacingTheResourceTargetOrCountingCollection() {
        Fake world = new Fake(Set.of(HIDDEN), Set.of(), Map.of(HIDDEN, VINE));
        var match = LocalResourceAcquisition.find(List.of(HIDDEN, HIDDEN), world).orElseThrow();
        assertEquals(HIDDEN, match.resource());
        assertEquals(VINE, match.plant());
        assertNull(match.aim());
        assertEquals(List.of(HIDDEN), world.plantQueries);
    }

    @Test void unavailableMiningCapabilityCannotTriggerTravelOrPlantRemoval() {
        Fake world = new Fake(Set.of(), Set.of(VISIBLE), Map.of(HIDDEN, VINE));
        assertTrue(LocalResourceAcquisition.find(List.of(HIDDEN, VISIBLE), world).isEmpty());
        assertTrue(world.aimQueries.isEmpty());
        assertTrue(world.plantQueries.isEmpty());
    }

    private static final class Fake implements LocalResourceAcquisition.World {
        final Set<BlockPos> mineable, visible;
        final Map<BlockPos, BlockPos> plants;
        final List<BlockPos> aimQueries = new ArrayList<>(), plantQueries = new ArrayList<>();
        Fake(Set<BlockPos> mineable, Set<BlockPos> visible, Map<BlockPos, BlockPos> plants) {
            this.mineable = mineable; this.visible = visible; this.plants = plants;
        }
        public boolean mineable(BlockPos target) { return mineable.contains(target); }
        public Optional<Vec3d> visibleAim(BlockPos target) {
            aimQueries.add(target);
            return visible.contains(target) ? Optional.of(Vec3d.ofCenter(target)) : Optional.empty();
        }
        public Optional<BlockPos> clearablePlant(BlockPos target) {
            plantQueries.add(target);
            return Optional.ofNullable(plants.get(target));
        }
    }
}
