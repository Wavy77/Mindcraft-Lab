package com.wavy.andynative.control;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class BreathingGoalSearchTest {
    @Test
    void acceptsOnlySupportedFourTallSixConnectedAirAndRanksNearestFirst() {
        Set<BlockPos> air = new HashSet<>();
        Set<BlockPos> support = new HashSet<>();
        addPocket(air, support, new BlockPos(2, 0, 0));
        addPocket(air, support, new BlockPos(5, 0, 0));

        List<BreathingGoalSearch.Candidate> result = BreathingGoalSearch.find(
            view(air, support),
            BlockPos.ORIGIN,
            8,
            4,
            10
        );

        assertEquals(2, result.size());
        assertEquals(new BlockPos(2, 0, 0), result.getFirst().feet());
        assertTrue(result.stream().allMatch(candidate -> candidate.verticalAir() >= 4));
        assertTrue(result.stream().allMatch(candidate -> candidate.connectedAir() >= 6));
    }

    @Test
    void rejectsTinyPocketAndUnsupportedAirColumn() {
        Set<BlockPos> air = new HashSet<>();
        Set<BlockPos> support = new HashSet<>();
        BlockPos tiny = new BlockPos(1, 0, 0);
        for (int y = 0; y < 4; y++) air.add(tiny.up(y));
        support.add(tiny.down());
        BlockPos unsupported = new BlockPos(3, 0, 0);
        for (int y = 0; y < 6; y++) air.add(unsupported.up(y));

        List<BreathingGoalSearch.Candidate> result = BreathingGoalSearch.find(
            view(air, support),
            BlockPos.ORIGIN,
            6,
            4,
            10
        );

        assertTrue(result.isEmpty());
    }

    private static void addPocket(Set<BlockPos> air, Set<BlockPos> support, BlockPos feet) {
        for (int y = 0; y < 4; y++) air.add(feet.up(y));
        air.add(feet.east());
        air.add(feet.east().up());
        support.add(feet.down());
    }

    private static BreathingGoalSearch.WorldView view(Set<BlockPos> air, Set<BlockPos> support) {
        return new BreathingGoalSearch.WorldView() {
            @Override
            public boolean loaded(BlockPos pos) {
                return true;
            }

            @Override
            public boolean air(BlockPos pos) {
                return air.contains(pos);
            }

            @Override
            public boolean solidSupport(BlockPos pos) {
                return support.contains(pos);
            }
        };
    }
}
