package com.wavy.andynative.planner;

import java.util.Comparator;
import java.util.List;

/** V1 material costs are route costs, not an admissible A* heuristic. */
public final class ScaffoldPolicy {
    public record Material(String item, int count, boolean falling, boolean flammable, double replacement) {}
    public static double score(Material material, boolean supported, boolean nearHeat) {
        return score(material, ScaffoldRequirement.ROUTE_DEFAULT, supported, nearHeat);
    }
    public static double score(Material material, ScaffoldRequirement requirement,
        boolean supported, boolean nearHeat) {
        if (material.count() <= 0
            || material.falling() && (!supported || !requirement.allowGravity())
            || material.flammable() && !requirement.allowFlammable()) {
            return Double.POSITIVE_INFINITY;
        }
        return 2 * material.replacement() + 3.0 / material.count()
            + (material.falling() ? 0.3 : 0)
            + (material.flammable() ? (nearHeat ? 4 : 0.4) : 0);
    }
    public static Material choose(List<Material> materials, boolean supported, boolean nearHeat) {
        return choose(materials, ScaffoldRequirement.ROUTE_DEFAULT, supported, nearHeat);
    }
    public static Material choose(List<Material> materials, ScaffoldRequirement requirement,
        boolean supported, boolean nearHeat) {
        return materials.stream().filter(m -> Double.isFinite(score(m, requirement, supported, nearHeat)))
            .min(Comparator.comparingDouble((Material m) -> score(m, requirement, supported, nearHeat))
                .thenComparing(Material::item)).orElse(null);
    }
    public static final class Selection {
        private Material selected;
        private int remaining;
        public Material select(List<Material> materials, boolean supported, boolean nearHeat) {
            return select(materials, ScaffoldRequirement.ROUTE_DEFAULT, supported, nearHeat);
        }
        public Material select(List<Material> materials, ScaffoldRequirement requirement,
            boolean supported, boolean nearHeat) {
            Material live = selected == null ? null : materials.stream()
                .filter(m -> m.item().equals(selected.item()) && m.count() > 0)
                .findFirst().orElse(null);
            boolean valid = live != null
                && Double.isFinite(score(live, requirement, supported, nearHeat));
            if (!valid || remaining <= 0) {
                selected = choose(materials, requirement, supported, nearHeat);
                remaining = selected == null ? 0 : selected.count();
            } else {
                selected = live;
                remaining = Math.min(remaining, live.count());
            }
            return selected;
        }
        public void placed() { remaining = Math.max(0, remaining - 1); }
        public String item() { return selected == null ? "" : selected.item(); }
        public int remaining() { return remaining; }
        public void reset() { selected = null; remaining = 0; }
    }
    private ScaffoldPolicy() {}
}
