package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptWorld;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Pure V1 route concepts. No world writes, controls, scheduling, or A* search. */
public final class RouteConcepts {
    public record Value(double activation, double cost, String reason) {}
    public record Score(double work, Map<String, Value> concepts, double uphillLength, double downhillLength) {
        public Score(double work, Map<String, Value> concepts) { this(work,concepts,0,0); }
        public Score { concepts = java.util.Collections.unmodifiableMap(new LinkedHashMap<>(concepts)); }
        public String dominant() {
            String name="NONE"; double largest=-1;
            for(var entry:concepts.entrySet()) if(entry.getValue().activation()>0 && entry.getValue().cost()>largest) {
                largest=entry.getValue().cost(); name=entry.getKey();
            }
            return name;
        }
        public double dislike() { Value value=concepts.get(dominant()); return value==null ? 0 : value.cost(); }
        public double total() { return work + dislike(); }
        public JsonObject json() {
            JsonObject result = new JsonObject(); result.addProperty("work", work);
            result.addProperty("dislike", dislike()); result.addProperty("total", total());
            result.addProperty("dominant_concept",dominant());
            result.addProperty("uphill_length",uphillLength); result.addProperty("downhill_length",downhillLength);
            JsonObject values = new JsonObject();
            concepts.forEach((name, value) -> { JsonObject v = new JsonObject();
                v.addProperty("activation", value.activation()); v.addProperty("cost", value.cost());
                v.addProperty("charged_cost",name.equals(dominant()) ? dislike() : 0);
                v.addProperty("dominant",name.equals(dominant()));
                v.addProperty("reason", value.reason()); values.add(name, v); });
            result.add("concepts", values); return result;
        }
    }
    private RouteConcepts() {}

    public static Score evaluate(GrowEdge edge, GrowEdge previous, BlockPos goal,
        ConceptWorld world, Set<BlockPos> alreadyRemoved) {
        return evaluate(edge, previous, null, goal, world, alreadyRemoved);
    }
    public record Context(GrowEdge edge, GrowEdge previous, Score previousScore, BlockPos goal, double distance,
        double surface, double cave, double confidence, boolean tunnel, double uphillLength, double downhillLength) {}
    static Context context(GrowEdge edge,GrowEdge previous,Score previousScore,BlockPos goal) {
        double distance = Math.sqrt(edge.from().getSquaredDistance(edge.to()));
        double surface = edge.evidence().stream().mapToDouble(s -> s.surface()).average().orElse(0);
        double cave = edge.evidence().stream().mapToDouble(s -> s.cave()).average().orElse(0);
        boolean tunnel = tunneling(edge, previous) || edge.skill() == GrowEdge.Skill.DIG_SIDE && !edge.breaks().isEmpty()
            && previousScore != null && previousScore.concepts().getOrDefault("TUNNELING",new Value(0,0,"absent")).activation() > 0;
        double uphillLength=edge.travel() && edge.rise()>0 ? distance
            +(previousScore!=null && previous!=null && previous.travel() && previous.rise()>0 ? previousScore.uphillLength() : 0) : 0;
        double downhillLength=edge.travel() && edge.descent()>0 ? distance
            +(previousScore!=null && previous!=null && previous.travel() && previous.descent()>0 ? previousScore.downhillLength() : 0) : 0;
        double confidence=edge.evidence().stream().mapToDouble(sample -> sample.confidence()).min().orElse(0);
        return new Context(edge,previous,previousScore,goal,distance,surface,cave,confidence,tunnel,uphillLength,downhillLength);
    }
    public static Score evaluate(GrowEdge edge, GrowEdge previous, Score previousScore,
        BlockPos goal, ConceptWorld world, Set<BlockPos> alreadyRemoved) {
        return evaluate(edge,previous,previousScore,goal,world,alreadyRemoved,ConceptModel.defaults());
    }
    static Score evaluate(GrowEdge edge,GrowEdge previous,Score previousScore,BlockPos goal,
        ConceptWorld world,Set<BlockPos> alreadyRemoved,ConceptModel model) {
        var c=context(edge,previous,previousScore,goal);
        double excavation=edge.breaks().stream().filter(p -> !alreadyRemoved.contains(p)).mapToDouble(world::breakCost).sum();
        return new Score(.15*c.distance()+excavation,model.evaluate(c),c.uphillLength(),c.downhillLength());
    }
    public static Value slope(double length, double cost, String reason) {
        return new Value(length>0 ? 1-Math.exp(-length/12) : 0,length>0 ? cost : 0,reason);
    }
    public static Value surface(double surface, double cave, double distance) {
        return new Value(surface, .05 * distance * (1 - Math.max(surface, cave)) * surface,
            "loaded-world surface evidence; no negative loop reward");
    }
    public static Value cave(double surface, double cave, double distance) {
        return new Value(cave, .05 * distance * (1 - Math.max(surface, cave)) * cave,
            "loaded-world cave evidence; alternative cheap travel context");
    }
    public static Value digDown(GrowEdge edge, GrowEdge previous, double distance) {
        boolean down = edge.skill() == GrowEdge.Skill.DIG_DOWN;
        int descent = edge.from().getY() - edge.to().getY();
        if (down && previous != null && previous.skill() == edge.skill() && previous.to().equals(edge.from()))
            descent += previous.from().getY() - previous.to().getY();
        return new Value(down ? Math.min(1,descent/2.0) : 0, down ? .1 * distance : 0,
            "sustained same-column descent; low preference cost");
    }
    public static Value digSide(GrowEdge edge, double distance) {
        boolean side = edge.skill() == GrowEdge.Skill.DIG_SIDE;
        return new Value(side ? 1 : 0, side ? 2 * distance : 0, "straight horizontal excavation at any bearing");
    }
    public static Value tunnelValue(boolean tunnel, double distance) {
        return new Value(tunnel ? 1 : 0, tunnel ? 5 * distance : 0,
            "compound excavation episode beyond one shaft or straight corridor");
    }
    public static Value offDirection(BlockPos from, BlockPos to, BlockPos goal) {
        double away = awayDistance(from, to, goal);
        return new Value(Math.min(1, away), 24 * away, "sustained increase in 3D goal distance ("
            + String.format(java.util.Locale.ROOT, "%.2f", away) + " blocks)");
    }
    public static Value switchMotor(GrowEdge edge, GrowEdge previous) {
        boolean changed = previous != null && previous.skill() != edge.skill();
        return new Value(changed ? 1 : 0, changed ? 1.5 : 0, "actual skill family changes; node creation alone is free");
    }

    static boolean tunneling(GrowEdge edge, GrowEdge previous) {
        if (edge.breaks().isEmpty()) return false;
        if (edge.skill() == GrowEdge.Skill.DIG_STAIR_UP || edge.skill() == GrowEdge.Skill.DIG_STAIR_DOWN) return true;
        return previous != null && !previous.breaks().isEmpty()
            && edge.skill() == GrowEdge.Skill.DIG_SIDE && previous.skill() == GrowEdge.Skill.DIG_SIDE
            && !sameBearing(previous, edge);
    }
    public static boolean sameBearing(GrowEdge a, GrowEdge b) {
        long ax = (long) a.to().getX() - a.from().getX(), ay = (long) a.to().getY() - a.from().getY(), az = (long) a.to().getZ() - a.from().getZ();
        long bx = (long) b.to().getX() - b.from().getX(), by = (long) b.to().getY() - b.from().getY(), bz = (long) b.to().getZ() - b.from().getZ();
        return ax * by == ay * bx && ax * bz == az * bx && ay * bz == az * by && ax * bx + ay * by + az * bz > 0;
    }
    /** Exact outward portion of a straight segment. Splitting the segment does not avoid the penalty. */
    public static double awayDistance(BlockPos a, BlockPos b, BlockPos goal) {
        double dx = (double) b.getX() - a.getX(), dy = (double) b.getY() - a.getY(), dz = (double) b.getZ() - a.getZ();
        double gx = (double) goal.getX() - a.getX(), gy = (double) goal.getY() - a.getY(), gz = (double) goal.getZ() - a.getZ();
        double length2 = dx * dx + dy * dy + dz * dz;
        if (length2 == 0) return 0;
        double t = Math.max(0, Math.min(1, (gx * dx + gy * dy + gz * dz) / length2));
        double minimum = Math.sqrt(square(gx - t * dx) + square(gy - t * dy) + square(gz - t * dz));
        double away = Math.sqrt(b.getSquaredDistance(goal)) - minimum;
        return away < .1 ? 0 : away;
    }
    private static double square(double x) { return x * x; }
}
