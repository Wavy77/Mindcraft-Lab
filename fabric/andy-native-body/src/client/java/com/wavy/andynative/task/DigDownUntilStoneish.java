package com.wavy.andynative.task;

import java.time.Duration;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Reactive single-column skill. The port exposes only the cell requested by
 * execution; there is no search, route selection, or hidden-column forecast. */
public final class DigDownUntilStoneish {
    public static final int DEFAULT_MAX_DEPTH = 16;
    private static final long STEP_TIMEOUT = Duration.ofSeconds(30).toNanos();
    private static final long ALIGN_TIMEOUT = Duration.ofSeconds(4).toNanos();
    private static final long INITIAL_FALL_GRACE = Duration.ofMillis(500).toNanos();
    private static final long INITIAL_FALL_TIMEOUT = Duration.ofSeconds(4).toNanos();
    private static final Set<String> CLEARABLE_PLANTS = Set.of(
        "short_grass", "tall_grass", "fern", "large_fern", "dead_bush", "vine", "glow_lichen", "leaf_litter"
    );
    private static final Set<String> DIG_THROUGH = Set.of(
        "grass_block", "dirt", "coarse_dirt", "rooted_dirt", "podzol", "mycelium",
        "mud", "clay", "sand", "red_sand", "gravel", "snow", "snow_block"
    );
    private static final Set<String> STONEISH = Set.of(
        "stone", "deepslate", "andesite", "granite", "diorite", "tuff", "calcite"
    );

    public enum Outcome { RUNNING, FOUND_STONE, UNSAFE, BLOCKED, MAX_DEPTH }
    public enum Phase { ALIGN, OBSERVE, BREAK, SETTLE, COMPLETE }
    public record Cell(String block, boolean fluid, boolean solid, boolean breakable) {}
    public interface Port {
        BlockPos feet();
        boolean grounded();
        default void recordInitialLanding(BlockPos feet) {}
        boolean immersed();
        boolean isAligned(BlockPos column);
        boolean align(BlockPos column);
        Cell observe(BlockPos position);
        void attackDown(BlockPos target);
        boolean overlapsColumnEdge(BlockPos column);
        void fixInitialFall(BlockPos hole);
        void release();
    }

    private final int maxDepth;
    private BlockPos origin;
    private BlockPos target;
    private int depth;
    private long stepStarted;
    private long initialFallFixStarted = -1L;
    private boolean initialAlignmentComplete;
    private boolean waitingForInitialLanding;
    private Outcome outcome = Outcome.RUNNING;
    private Phase phase = Phase.OBSERVE;
    private String detail = "";

    public DigDownUntilStoneish(int maxDepth) {
        if (maxDepth < 1 || maxDepth > 64) throw new IllegalArgumentException("max_depth must be between 1 and 64");
        this.maxDepth = maxDepth;
    }

    public void start(BlockPos feet, long now) {
        origin = feet.toImmutable();
        target = null;
        depth = 0;
        stepStarted = now;
        initialFallFixStarted = -1L;
        initialAlignmentComplete = false;
        waitingForInitialLanding = false;
        outcome = Outcome.RUNNING;
        phase = Phase.OBSERVE;
        detail = "observe_current_support";
    }

    public void tick(Port port, long now) {
        if (outcome != Outcome.RUNNING) { port.release(); return; }
        BlockPos feet = port.feet();
        if (port.immersed()) { finish(port, Outcome.UNSAFE, "fluid_at_player"); return; }
        if (now - stepStarted > STEP_TIMEOUT) {
            finish(port, Outcome.BLOCKED, "step_timeout_" + phase.name().toLowerCase()); return;
        }
        if (!initialAlignmentComplete && !port.grounded()) {
            waitingForInitialLanding = true;
            detail = "waiting_for_initial_landing";
            port.release();
            return;
        }
        if (waitingForInitialLanding) {
            origin = feet.toImmutable();
            port.recordInitialLanding(origin);
            waitingForInitialLanding = false;
            phase = Phase.OBSERVE;
            stepStarted = now;
        }
        if (feet.getX() != origin.getX() || feet.getZ() != origin.getZ()) {
            finish(port, Outcome.BLOCKED, "left_digging_column"); return;
        }
        if (!initialAlignmentComplete) {
            if (phase != Phase.ALIGN && port.isAligned(origin)) {
                initialAlignmentComplete = true;
            } else {
                if (phase != Phase.ALIGN) {
                    phase = Phase.ALIGN;
                    stepStarted = now;
                }
                if (now - stepStarted >= ALIGN_TIMEOUT) {
                    finish(port, Outcome.BLOCKED, "initial_alignment_timeout"); return;
                }
                detail = "align_before_digging";
                // Once started, finish align()'s tighter centering contract;
                // do not stop early just because the looser isaligned() passes.
                if (!port.align(origin)) return;
                initialAlignmentComplete = true;
                phase = Phase.OBSERVE;
                stepStarted = now;
            }
        }
        if (phase == Phase.BREAK) {
            Cell current = port.observe(target);
            if (current.fluid()) { finish(port, Outcome.UNSAFE, "fluid_exposed"); return; }
            if (!current.solid()) {
                port.release();
                depth++;
                phase = Phase.SETTLE;
                stepStarted = now;
                detail = "support_removed_wait_for_landing";
                // Only now is the next layer exposed. Never inspect it before removal.
                checkLanding(port);
                return;
            }
            Outcome classification = classify(current);
            if (classification != Outcome.RUNNING) {
                finish(port, classification, "target_changed_" + current.block()); return;
            }
            port.attackDown(target);
            return;
        }
        if (phase == Phase.SETTLE) {
            port.release();
            if (!checkLanding(port)) return;
            // A stale onGround flag in the removal tick must not start another break.
            if (port.grounded() && feet.equals(target)) {
                phase = Phase.OBSERVE;
                stepStarted = now;
                detail = "landed_observe_revealed_support";
            } else if (detectInitialFallStall(port, now)) {
                fixInitialFall(port, now);
            }
            return;
        }
        if (!port.grounded()) {
            detail = "waiting_for_landing";
            port.release();
            return;
        }
        target = feet.down().toImmutable();
        Cell support = port.observe(target);
        Outcome classification = classify(support);
        if (classification != Outcome.RUNNING) {
            finish(port, classification, "encountered_" + support.block()); return;
        }
        if (depth >= maxDepth) { finish(port, Outcome.MAX_DEPTH, "maximum_layers_reached"); return; }
        phase = Phase.BREAK;
        stepStarted = now;
        detail = "dig_current_support";
        port.attackDown(target);
    }

    private boolean checkLanding(Port port) {
        Cell landing = port.observe(target.down());
        if (landing.fluid() || !landing.solid()) {
            finish(port, Outcome.UNSAFE, landing.fluid() ? "fluid_below_removed_support" : "open_drop_below_removed_support");
            return false;
        }
        return true;
    }

    private boolean detectInitialFallStall(Port port, long now) {
        return depth == 1 && port.grounded() && port.feet().equals(origin)
            && now - stepStarted >= INITIAL_FALL_GRACE
            && (initialFallFixStarted >= 0L || port.overlapsColumnEdge(target));
    }

    private void fixInitialFall(Port port, long now) {
        // Revalidate the hole: a server correction must never cause us to dig a neighbour.
        Cell hole = port.observe(target);
        if (hole.fluid() || hole.solid()) {
            finish(port, hole.fluid() ? Outcome.UNSAFE : Outcome.BLOCKED,
                "initial_fall_hole_changed");
            return;
        }
        if (initialFallFixStarted < 0L) initialFallFixStarted = now;
        if (now - initialFallFixStarted >= INITIAL_FALL_TIMEOUT) {
            finish(port, Outcome.BLOCKED, "initial_fall_recenter_timeout");
            return;
        }
        detail = "fix_initial_fall_recenter";
        port.fixInitialFall(target);
    }

    public static Outcome classify(Cell cell) {
        String block = cell.block().replace("minecraft:", "");
        if (cell.fluid() || !cell.solid()) return Outcome.UNSAFE;
        if (!cell.breakable() || "bedrock".equals(block)) return Outcome.BLOCKED;
        if (STONEISH.contains(block)) return Outcome.FOUND_STONE;
        return DIG_THROUGH.contains(block) ? Outcome.RUNNING : Outcome.BLOCKED;
    }

    /** Clear only a visible plant above the support in this digging column.
     * Removing it must not change the support target, depth, or step deadline. */
    public static boolean isClearablePlant(Cell cell) {
        return cell != null && !cell.fluid() && !cell.solid() && cell.breakable()
            && CLEARABLE_PLANTS.contains(cell.block().replace("minecraft:", ""));
    }

    static boolean canAttackDownHit(BlockPos support, BlockPos hit, Cell cell) {
        if (support == null || hit == null) return false;
        if (hit.equals(support)) return true;
        return hit.getX() == support.getX() && hit.getZ() == support.getZ()
            && hit.getY() > support.getY() && hit.getY() <= support.getY() + 2
            && isClearablePlant(cell);
    }

    private void finish(Port port, Outcome result, String why) {
        port.release();
        outcome = result;
        detail = why;
        phase = Phase.COMPLETE;
    }

    public Outcome outcome() { return outcome; }
    public void pauseForSafety(long elapsed) {
        stepStarted += Math.max(0L, elapsed);
        if (initialFallFixStarted >= 0L) initialFallFixStarted += Math.max(0L, elapsed);
    }
    public Phase phase() { return phase; }
    public String detail() { return detail; }
    public int depth() { return depth; }
    public int maxDepth() { return maxDepth; }
    public BlockPos target() { return target; }
}
