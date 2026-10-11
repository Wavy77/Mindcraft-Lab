package com.wavy.andynative.planner;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Goal-relative anchors and geometric skill estimates, never voxel neighbors. */
public final class MacroNodeGenerator {
    public interface World {
        boolean known(BlockPos p);
        boolean passable(BlockPos p);
        boolean support(BlockPos p);
        /** Level RUN shortcuts require a full floor cell, not merely some collision. */
        default boolean walkingSupport(BlockPos p) { return support(p); }
        boolean breakable(BlockPos p);
        String material(BlockPos p);
        BlockPos surface(int x, int z);
        default int maxDropDistance() { return VoxelRoutePlanner.MAX_SAFE_DROP; }
    }
    private static final int[][] DIRECTIONS = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
    private MacroNodeGenerator() {}

    static List<BlockPos> candidates(World world, BlockPos from, BlockPos goal) {
        Set<BlockPos> result = new LinkedHashSet<>();
        result.add(goal);
        result.add(new BlockPos(goal.getX(), from.getY(), goal.getZ()));
        result.add(new BlockPos(from.getX(), goal.getY(), from.getZ()));
        addSurface(world, result, goal.getX(), goal.getZ());
        // At most four neighboring entry columns, plus bounded upward exits.
        for (int[] d : DIRECTIONS) {
            addSurface(world, result, goal.getX() + d[0], goal.getZ() + d[1]);
            result.add(goal.add(d[0], 0, d[1]));
        }
        BlockPos surface = world.surface(from.getX(), from.getZ());
        int exitY = surface == null ? goal.getY() : Math.max(goal.getY(), surface.getY());
        int rise = exitY - from.getY();
        if (rise > 0 && rise <= MacroPlanner.VERTICAL_RADIUS) {
            for (int[] d : DIRECTIONS) result.add(from.add(d[0] * rise, rise, d[1] * rise));
        }
        result.remove(from);
        return List.copyOf(result);
    }
    private static void addSurface(World w, Set<BlockPos> result, int x, int z) {
        BlockPos p = w.surface(x, z);
        if (p != null) result.add(p);
    }

    /** Each sample inspects geometry only; it never becomes a search node. */
    private record Sample(BlockPos end, MacroPlan.Skill skill, String material, String heading) {}

    static List<MacroPlan.Step> estimate(World w, BlockPos from, BlockPos to, boolean xFirst) {
        int dx = to.getX() - from.getX(), dy = to.getY() - from.getY(), dz = to.getZ() - from.getZ();
        List<Sample> samples = new ArrayList<>();
        if (dy < 0 && Math.abs(dx) <= 1 && Math.abs(dz) <= 1) {
            boolean enteringDrop = dx != 0 || dz != 0;
            BlockPos entry = new BlockPos(to.getX(), from.getY(), to.getZ());
            if (enteringDrop && (!knownBody(w, entry) || !w.passable(entry) || !w.passable(entry.up()))) return null;
            int fall = 0;
            for (int y = from.getY() - 1; y >= to.getY(); y--) {
                BlockPos p = new BlockPos(to.getX(), y, to.getZ());
                if (!knownBody(w, p)) return null;
                boolean air = w.passable(p);
                // A ledge may enter a clear drop, not mine sideways through a floor.
                if (enteringDrop && !air) return null;
                if (!air && !w.breakable(p)) return null;
                fall = air ? fall + 1 : 0;
                if (fall > w.maxDropDistance()) return null;
                samples.add(new Sample(p, air ? MacroPlan.Skill.DROP : MacroPlan.Skill.DIG_DOWN,
                    air ? "air" : w.material(p), "down"));
            }
            if (!w.support(to.down())) return null;
        } else if (dy > 0 && ((Math.abs(dx) == dy && dz == 0) || (Math.abs(dz) == dy && dx == 0))) {
            int sx = Integer.signum(dx), sz = Integer.signum(dz);
            for (int i = 1; i <= dy; i++) {
                BlockPos p = from.add(sx * i, i, sz * i);
                if (!knownBody(w, p) || !w.known(p.up()) || !w.support(p.down())) return null;
                for (BlockPos block : List.of(p, p.up(), p.up(2))) {
                    if (!w.known(block) || !w.passable(block) && !w.breakable(block)) return null;
                }
                samples.add(new Sample(p, MacroPlan.Skill.DIG_STAIR_UP, bodyMaterial(w, p), "up"));
            }
        } else if (dy == 0 && (dx != 0 || dz != 0)) {
            BlockPos p = from;
            int[] axes = xFirst ? new int[]{0, 1} : new int[]{1, 0};
            for (int axis : axes) {
                int n = axis == 0 ? dx : dz;
                for (int i = 0; i < Math.abs(n); i++) {
                    p = p.add(axis == 0 ? Integer.signum(n) : 0, 0, axis == 1 ? Integer.signum(n) : 0);
                    if (!knownBody(w, p) || !w.support(p.down())) return null;
                    boolean clear = w.passable(p) && w.passable(p.up());
                    if (!clear && ((!w.passable(p) && !w.breakable(p))
                        || (!w.passable(p.up()) && !w.breakable(p.up())))) return null;
                    samples.add(new Sample(p, clear ? MacroPlan.Skill.RUN : MacroPlan.Skill.DIG_SIDE,
                        clear ? w.material(p.down()) : bodyMaterial(w, p), clear ? "run" : "axis" + axis));
                }
            }
        } else return null;
        List<MacroPlan.Step> steps = group(from, samples);
        // A macro endpoint must be a stable stance. Do not promise a digdown
        // ending in mid-air when opening a suspended cap over an empty shaft.
        return steps.stream().allMatch(step -> w.support(step.to().down())) ? steps : null;
    }

    private static boolean knownBody(World w, BlockPos p) {
        return w.known(p) && w.known(p.up()) && w.known(p.down());
    }
    private static String bodyMaterial(World w, BlockPos p) {
        if (w.passable(p)) return w.passable(p.up()) ? w.material(p.down()) : w.material(p.up());
        return w.passable(p.up()) || w.material(p).equals(w.material(p.up()))
            ? w.material(p) : w.material(p) + "+" + w.material(p.up());
    }
    private static List<MacroPlan.Step> group(BlockPos from, List<Sample> samples) {
        List<MacroPlan.Step> result = new ArrayList<>();
        int i = 0;
        while (i < samples.size()) {
            Sample first = samples.get(i);
            int end = i + 1;
            while (end < samples.size() && samples.get(end).skill() == first.skill()
                && samples.get(end).material().equals(first.material())
                && samples.get(end).heading().equals(first.heading())) end++;
            String boundary = end == samples.size() ? "skill endpoint"
                : samples.get(end).skill() == first.skill() && samples.get(end).heading().equals(first.heading())
                    ? "material " + first.material() + " -> " + samples.get(end).material()
                    : "motor " + first.skill() + " -> " + samples.get(end).skill();
            BlockPos to = samples.get(end - 1).end();
            result.add(new MacroPlan.Step(first.skill(), from, to, end - i, first.material(), boundary));
            from = to;
            i = end;
        }
        return result;
    }
}
