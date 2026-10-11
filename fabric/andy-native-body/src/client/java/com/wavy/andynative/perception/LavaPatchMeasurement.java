package com.wavy.andynative.perception;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Shared, read-only same-layer source-lava measurement. No concept or portal decisions. */
public final class LavaPatchMeasurement {
    public interface Field {
        boolean known(BlockPos position);
        boolean sourceLava(BlockPos position);
    }
    public record Result(List<BlockPos> blocks, boolean complete, boolean limited, boolean unknown, int examined) {
        public Result { blocks = List.copyOf(blocks); }
        public int spanX() { return span(true); }
        public int spanZ() { return span(false); }
        private int span(boolean x) {
            if (blocks.isEmpty()) return 0;
            int min = Integer.MAX_VALUE, max = Integer.MIN_VALUE;
            for (BlockPos p : blocks) { int value = x ? p.getX() : p.getZ(); min = Math.min(min, value); max = Math.max(max, value); }
            return max - min + 1;
        }
    }
    public static final class Probe {
        private final BlockPos seed;
        private final int maximum;
        private final ArrayDeque<BlockPos> queue = new ArrayDeque<>();
        private final Set<BlockPos> seen = new HashSet<>();
        private final List<BlockPos> blocks = new ArrayList<>();
        private boolean unknown;
        private int examined;
        public Probe(BlockPos seed, int maximum) {
            if (maximum < 1) throw new IllegalArgumentException("positive lava measurement limit required");
            this.seed = seed.toImmutable(); this.maximum = maximum; queue.add(this.seed);
        }
        public BlockPos seed() { return seed; }
        public boolean done() { return queue.isEmpty() || blocks.size() >= maximum; }
        public void step(Field field, int budget) {
            if (budget < 1) throw new IllegalArgumentException("positive probe budget required");
            for (int work = 0; work < budget && !done(); work++) {
                BlockPos p = queue.removeFirst();
                if (!seen.add(p)) continue;
                examined++;
                if (!field.known(p)) { unknown = true; continue; }
                if (!field.sourceLava(p)) continue;
                blocks.add(p);
                queue.add(p.west()); queue.add(p.east()); queue.add(p.north()); queue.add(p.south());
            }
        }
        public Result result() {
            boolean limited = blocks.size() >= maximum && !queue.isEmpty();
            return new Result(blocks, done() && !limited && !unknown, limited, unknown, examined);
        }
    }
    public static Result measure(Field field, BlockPos seed, int maximum) {
        Probe probe = new Probe(seed, maximum);
        while (!probe.done()) probe.step(field, 64);
        return probe.result();
    }
    private LavaPatchMeasurement() {}
}
