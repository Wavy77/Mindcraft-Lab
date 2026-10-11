package com.wavy.andynative.task;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import net.minecraft.util.math.BlockPos;

/** Cheap geometry for one authoritative excavation step at a time. */
final class ReactiveExcavationPlanner {
    private ReactiveExcavationPlanner() {}

    static List<BlockPos> candidates(BlockPos feet, BlockPos target, int sequence) {
        int dx = Integer.compare(target.getX(), feet.getX());
        int dz = Integer.compare(target.getZ(), feet.getZ());
        int dy = target.getY() - feet.getY();
        List<int[]> toward = new ArrayList<>(2);
        if (Math.abs(target.getX() - feet.getX()) >= Math.abs(target.getZ() - feet.getZ())) {
            if (dx != 0) toward.add(new int[] { dx, 0 });
            if (dz != 0) toward.add(new int[] { 0, dz });
        } else {
            if (dz != 0) toward.add(new int[] { 0, dz });
            if (dx != 0) toward.add(new int[] { dx, 0 });
        }
        int[][] cardinals = { { 1, 0 }, { 0, 1 }, { -1, 0 }, { 0, -1 } };
        LinkedHashSet<BlockPos> result = new LinkedHashSet<>();

        if (dy >= -2) {
            for (int[] direction : toward) result.add(feet.add(direction[0], 0, direction[1]));
        }
        if (dy < 0) {
            for (int[] direction : toward) result.add(feet.add(direction[0], -1, direction[1]));
            for (int i = 0; i < cardinals.length; i++) {
                int[] direction = cardinals[(i + Math.floorMod(sequence, cardinals.length)) % cardinals.length];
                result.add(feet.add(direction[0], -1, direction[1]));
            }
        }
        for (int[] direction : toward) result.add(feet.add(direction[0], 0, direction[1]));
        if (dy > 0) {
            for (int[] direction : toward) result.add(feet.add(direction[0], 1, direction[1]));
            for (int i = 0; i < cardinals.length; i++) {
                int[] direction = cardinals[(i + Math.floorMod(sequence, cardinals.length)) % cardinals.length];
                result.add(feet.add(direction[0], 1, direction[1]));
            }
        }
        for (int i = 0; i < cardinals.length; i++) {
            int[] direction = cardinals[(i + Math.floorMod(sequence, cardinals.length)) % cardinals.length];
            result.add(feet.add(direction[0], 0, direction[1]));
        }
        result.remove(feet);
        return List.copyOf(result);
    }
}
