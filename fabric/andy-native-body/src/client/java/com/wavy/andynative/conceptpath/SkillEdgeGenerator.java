package com.wavy.andynative.conceptpath;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Skill applicability from bounded corridor checks. No path search and no motor calls. */
public final class SkillEdgeGenerator {
    private static final double HALF_WIDTH = .31;
    private static final int MAX_SAFE_FALL = 3;
    private SkillEdgeGenerator() {}

    public static List<ConceptPlan.Edge> connect(ConceptWorld world,
        ConceptNodeGenerator.Node from, ConceptNodeGenerator.Node to) {
        BlockPos a = from.position(), b = to.position();
        if (a.equals(b) || !world.known(a) || !world.known(b)) return List.of();
        int dy = b.getY() - a.getY();
        int horizontal = Math.max(Math.abs(b.getX() - a.getX()), Math.abs(b.getZ() - a.getZ()));
        Trace trace;
        ConceptPlan.Skill skill;
        if (dy == 0 && horizontal > 0) {
            trace = horizontal(world, a, b);
            if (trace == null) return List.of();
            skill = trace.breaks.isEmpty() ? ConceptPlan.Skill.RUN : ConceptPlan.Skill.DIG_SIDE;
        } else if (dy < 0 && horizontal == 0) {
            trace = down(world, a, b);
            skill = ConceptPlan.Skill.DIG_DOWN;
        } else if (dy != 0 && horizontal == Math.abs(dy)) {
            // A stair skill changes one level per horizontal cell. Long travel plus a short rise
            // is a RUN + vertical skill composition, not an enormous shallow excavation edge.
            // The X/Z bearing is unrestricted (e.g. six X, two Z, six Y is valid).
            trace = stair(world, a, b);
            skill = dy > 0 ? ConceptPlan.Skill.DIG_STAIR_UP : ConceptPlan.Skill.DIG_STAIR_DOWN;
        } else return List.of(); // SWIM, PLACE and unsupported vertical ascent are outside this dry V1.
        if (trace == null || trace.supports.stream().anyMatch(trace.breaks::contains)) return List.of();
        List<ConceptProbe.Sample> evidence = new ArrayList<>(); evidence.add(from.sample());
        int changes = 0; ConceptProbe.Sample previous = from.sample();
        // Sparse concept evidence, independent of the denser collision/body checks.
        for (int i = 1; i <= 3; i++) {
            BlockPos p = trace.centers.get((int) Math.round((trace.centers.size() - 1) * i / 4.0));
            if (p.equals(previous.position())) continue;
            ConceptProbe.Sample sample = p.equals(b) ? to.sample() : ConceptProbe.at(world, p);
            if (sample.confidence() < .6) return List.of();
            if (sample.dominant() != previous.dominant() && sample.difference(previous) >= .3) {
                changes++;
                // A long RUN should end near a substantial boundary, then be reconsidered.
                if (skill == ConceptPlan.Skill.RUN && p.getSquaredDistance(a) > 9 && p.getSquaredDistance(b) > 9)
                    return List.of();
            }
            evidence.add(sample); previous = sample;
        }
        if (previous.dominant() != to.sample().dominant() && previous.difference(to.sample()) >= .3) {
            changes++;
            if (skill == ConceptPlan.Skill.RUN) {
                // Refine only a substantial transition; three extra probes prevent placing the endpoint far beyond it.
                var low = previous; var high = to.sample();
                for (int i = 0; i < 3 && low.position().getSquaredDistance(high.position()) > 1; i++) {
                    var mid = ConceptProbe.at(world, interpolate(low.position(), high.position(), .5));
                    if (mid.confidence() < .6) return List.of();
                    if (mid.dominant() == low.dominant() && mid.difference(low) < .3) low = mid;
                    else high = mid;
                }
                if (high.position().getSquaredDistance(b) > 9) return List.of();
                evidence.add(high);
            }
        }
        if (!evidence.getLast().position().equals(b)) evidence.add(to.sample());
        double excavation = trace.breaks.stream().mapToDouble(world::breakCost).sum();
        double distance = skill == ConceptPlan.Skill.DIG_DOWN ? -dy : Math.sqrt(a.getSquaredDistance(b));
        double cost = MacroCostModel.estimate(skill, distance, excavation, from.sample(), to.sample(), changes);
        return List.of(new ConceptPlan.Edge(skill, a, b, cost, trace.breaks, trace.supports, evidence, changes));
    }

    private static final class Trace {
        final Set<BlockPos> breaks = new LinkedHashSet<>(), supports = new LinkedHashSet<>();
        final List<BlockPos> centers = new ArrayList<>();
    }
    private static boolean body(ConceptWorld w, Trace trace, BlockPos p, BlockPos origin) {
        if (!w.known(p) || !w.dry(p)) return false;
        // The incoming skill clears its endpoint body; this is the outgoing skill's starting stance.
        if (p.equals(origin) || p.equals(origin.up()) || w.passable(p)) return true;
        if (!Double.isFinite(w.breakCost(p))) return false;
        trace.breaks.add(p.toImmutable()); return true;
    }
    private static boolean floor(ConceptWorld w, Trace trace, BlockPos p) {
        if (!w.known(p) || !w.dry(p) || !w.support(p)) return false;
        trace.supports.add(p.toImmutable()); return true;
    }

    /** Reuse the body sweep for observed surface travel without changing its landing policy. */
    public static boolean clearTravelBody(ConceptWorld world, BlockPos a, BlockPos b) {
        if (b.getY()-a.getY()>1) return false; // A tall ledge needs another motor, not an ascending RUN.
        Trace trace=new Trace();
        int y=Math.max(a.getY(),b.getY());
        for (BlockPos p : swept(new BlockPos(a.getX(),y,a.getZ()),new BlockPos(b.getX(),y,b.getZ()))) {
            if (!body(world,trace,p,a) || !body(world,trace,p.up(),a)) return false;
        }
        if (!body(world,trace,b,a) || !body(world,trace,b.up(),a)) return false;
        return trace.breaks.isEmpty();
    }

    /** Continuous player-width sweep; arbitrary headings, including shallow non-45-degree lines. */
    private static Trace horizontal(ConceptWorld w, BlockPos a, BlockPos b) {
        Trace trace = new Trace();
        for (BlockPos p : swept(a, b)) {
            if (!floor(w, trace, p.down()) || !body(w, trace, p, a) || !body(w, trace, p.up(), a)) return null;
        }
        int n = Math.max(Math.abs(b.getX() - a.getX()), Math.abs(b.getZ() - a.getZ()));
        for (int i = 0; i <= n; i++) trace.centers.add(interpolate(a, b, i / (double) n));
        return trace;
    }

    /** Mine the cap and validate the complete fall to a stable floor, not each temporary air pose. */
    private static Trace down(ConceptWorld w, BlockPos a, BlockPos b) {
        Trace trace = new Trace(); int fall = 0; trace.centers.add(a);
        for (int y = a.getY() - 1; y >= b.getY(); y--) {
            BlockPos p = new BlockPos(a.getX(), y, a.getZ());
            if (!body(w, trace, p, a)) return null;
            fall = w.passable(p) ? fall + 1 : 0;
            if (fall > MAX_SAFE_FALL) return null;
            trace.centers.add(p);
        }
        return floor(w, trace, b.down()) ? trace : null;
    }

    private static Trace stair(ConceptWorld w, BlockPos a, BlockPos b) {
        Trace trace = new Trace();
        int n = Math.max(Math.abs(b.getX() - a.getX()), Math.abs(b.getZ() - a.getZ()));
        BlockPos previous = a; trace.centers.add(a);
        for (int i = 1; i <= n; i++) {
            BlockPos p = interpolate(a, b, i / (double) n);
            // Sweep both endpoint-height body poses and the jump/fall arc over each horizontal step.
            int arcY = Math.max(p.getY(), previous.getY());
            BlockPos flatStart = new BlockPos(previous.getX(), arcY, previous.getZ());
            BlockPos flatEnd = new BlockPos(p.getX(), arcY, p.getZ());
            for (BlockPos cell : swept(flatStart, flatEnd)) {
                if (!body(w, trace, cell, a) || !body(w, trace, cell.up(), a)) return null;
            }
            if (!floor(w, trace, p.down()) || !body(w, trace, p, a) || !body(w, trace, p.up(), a)) return null;
            if (p.getY() > previous.getY() && !body(w, trace, previous.up(2), a)) return null;
            trace.centers.add(p); previous = p;
        }
        return trace;
    }

    private static BlockPos interpolate(BlockPos a, BlockPos b, double t) {
        return new BlockPos((int) Math.round(a.getX() + t * (b.getX() - a.getX())),
            (int) Math.round(a.getY() + t * (b.getY() - a.getY())),
            (int) Math.round(a.getZ() + t * (b.getZ() - a.getZ())));
    }
    private static List<BlockPos> swept(BlockPos a, BlockPos b) {
        List<BlockPos> result = new ArrayList<>();
        double x = a.getX() + .5, z = a.getZ() + .5;
        double dx = b.getX() - a.getX(), dz = b.getZ() - a.getZ();
        for (int bx = Math.min(a.getX(), b.getX()); bx <= Math.max(a.getX(), b.getX()); bx++)
            for (int bz = Math.min(a.getZ(), b.getZ()); bz <= Math.max(a.getZ(), b.getZ()); bz++) {
                if (intersects(x, z, dx, dz, bx - HALF_WIDTH, bx + 1 + HALF_WIDTH, bz - HALF_WIDTH, bz + 1 + HALF_WIDTH))
                    result.add(new BlockPos(bx, a.getY(), bz));
            }
        return result;
    }
    private static boolean intersects(double x, double z, double dx, double dz,
        double minX, double maxX, double minZ, double maxZ) {
        double low = 0, high = 1;
        if (Math.abs(dx) < 1e-12) { if (x < minX || x > maxX) return false; }
        else { double p = (minX - x) / dx, q = (maxX - x) / dx; low = Math.max(low, Math.min(p, q)); high = Math.min(high, Math.max(p, q)); }
        if (Math.abs(dz) < 1e-12) { if (z < minZ || z > maxZ) return false; }
        else { double p = (minZ - z) / dz, q = (maxZ - z) / dz; low = Math.max(low, Math.min(p, q)); high = Math.min(high, Math.max(p, q)); }
        return low <= high;
    }
}
