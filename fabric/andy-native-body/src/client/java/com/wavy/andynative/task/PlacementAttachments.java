package com.wavy.andynative.task;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.function.Predicate;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;

/** Placement geometry shared by command construction and replay; never chooses inventory. */
public final class PlacementAttachments {
    private static final List<Direction> ORDER = List.of(
        Direction.DOWN, Direction.NORTH, Direction.SOUTH, Direction.WEST, Direction.EAST, Direction.UP);

    private PlacementAttachments() {}

    public record Attachment(BlockPos block, Direction face) {
        public Attachment { block = block.toImmutable(); }
        public BlockPos destination() { return block.offset(face); }
        public Vec3d aim() {
            return Vec3d.ofCenter(block).add(face.getOffsetX() * 0.499,
                face.getOffsetY() * 0.499, face.getOffsetZ() * 0.499);
        }
    }
    public record SupportPlacement(BlockPos target, Attachment attachment) {}

    public static List<Attachment> candidates(BlockPos target, Attachment preferred,
        Predicate<BlockPos> usableSupport) {
        var result = new ArrayList<Attachment>();
        if (preferred != null && preferred.destination().equals(target)
            && usableSupport.test(preferred.block())) result.add(preferred);
        for (Direction fromTarget : ORDER) {
            var candidate = new Attachment(target.offset(fromTarget), fromTarget.getOpposite());
            if (!result.contains(candidate) && usableSupport.test(candidate.block())) result.add(candidate);
        }
        return List.copyOf(result);
    }

    /** Find at most maxBlocks adjoining supports, then place from existing terrain inward. */
    public static List<SupportPlacement> repair(BlockPos target, Attachment preferred,
        Predicate<BlockPos> usableSupport, Predicate<BlockPos> mayPlace, int maxBlocks) {
        record Need(List<BlockPos> cells) {}
        var queue = new ArrayDeque<Need>();
        var seen = new HashSet<BlockPos>();
        seen.add(target);
        var starts = new ArrayList<BlockPos>();
        if (preferred != null && preferred.destination().equals(target)) starts.add(preferred.block());
        for (Direction direction : ORDER) starts.add(target.offset(direction));
        if (maxBlocks < 1) return List.of();
        for (BlockPos p : starts) if (mayPlace.test(p) && seen.add(p)) queue.add(new Need(List.of(p)));
        while (!queue.isEmpty()) {
            List<BlockPos> cells = queue.removeFirst().cells();
            BlockPos outer = cells.getLast();
            List<Attachment> anchors = candidates(outer, null, usableSupport);
            if (!anchors.isEmpty()) {
                var result = new ArrayList<SupportPlacement>();
                Attachment attach = anchors.getFirst();
                for (int i = cells.size() - 1; i >= 0; i--) {
                    BlockPos cell = cells.get(i);
                    result.add(new SupportPlacement(cell, attach));
                    if (i > 0) {
                        BlockPos next = cells.get(i - 1);
                        attach = new Attachment(cell, ORDER.stream()
                            .filter(direction -> cell.offset(direction).equals(next)).findFirst().orElseThrow());
                    }
                }
                return List.copyOf(result);
            }
            if (cells.size() >= maxBlocks) continue;
            for (Direction direction : ORDER) {
                BlockPos p = outer.offset(direction);
                if (!mayPlace.test(p) || !seen.add(p)) continue;
                var extended = new ArrayList<>(cells);
                extended.add(p);
                queue.addLast(new Need(List.copyOf(extended)));
            }
        }
        return List.of();
    }
}
