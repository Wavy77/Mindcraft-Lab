package com.wavy.andynative.conceptpath;

/** Deterministic work prices modified by skill suitability, not activation used as distance. */
public final class MacroCostModel {
    private MacroCostModel() {}
    public static double estimate(ConceptPlan.Skill skill, double distance, double excavation,
        ConceptProbe.Sample from, ConceptProbe.Sample to, int changes) {
        double confidencePenalty = 2 * (2 - from.confidence() - to.confidence());
        double compatibility = switch (skill) {
            case RUN -> .5 * (1 - Math.max(Math.min(from.surface(), to.surface()), Math.min(from.cave(), to.cave())));
            case DIG_SIDE -> 2 * Math.min(from.surface(), to.surface());
            default -> 0;
        };
        double unit = switch (skill) {
            case RUN -> .1;
            case DIG_DOWN, DIG_SIDE, DIG_UP -> 2;
            case DIG_STAIR_UP, DIG_STAIR_DOWN -> 2.5;
            case SWIM, PLACE -> 4;
        };
        return distance * unit + excavation + compatibility + confidencePenalty + .25 * changes;
    }
}
