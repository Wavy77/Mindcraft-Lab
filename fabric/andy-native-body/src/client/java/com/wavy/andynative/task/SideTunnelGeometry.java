package com.wavy.andynative.task;

import net.minecraft.util.math.BlockPos;
import java.util.function.Predicate;

/** Pure grid geometry and obstruction feedback, independent of mining speed. */
final class SideTunnelGeometry {
    record Heading(int dx, int dz, double yaw) {}
    static Heading heading(double yaw) {
        int quarter = Math.floorMod((int) Math.round(yaw / 90.0), 4);
        return switch (quarter) {
            case 0 -> new Heading(0, 1, 0);
            case 1 -> new Heading(-1, 0, 90);
            case 2 -> new Heading(0, -1, 180);
            default -> new Heading(1, 0, -90);
        };
    }
    static double progress(BlockPos start, Heading heading, double x, double z) {
        return (x - (start.getX() + 0.5)) * heading.dx()
            + (z - (start.getZ() + 0.5)) * heading.dz();
    }
    static BlockPos obstruction(BlockPos start, Heading heading, int firstColumn, int lastColumn,
                                BlockPos current, Predicate<BlockPos> blocked) {
        // Keep the target stable throughout a slow break; never alternate on a timer.
        if (current != null && blocked.test(current)) return current;
        for (int step = Math.max(0, firstColumn); step <= lastColumn; step++) {
            BlockPos feet = start.add(heading.dx() * step, 0, heading.dz() * step);
            // From standing eye height the upper block can occlude a ray aimed
            // into the lower block. Clear the head cell first when both are solid.
            if (blocked.test(feet.up())) return feet.up();
            if (blocked.test(feet)) return feet;
        }
        return null;
    }
}
