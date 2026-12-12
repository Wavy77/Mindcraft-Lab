package com.wavy.andynative.conceptgrow;

import net.minecraft.util.math.BlockPos;

/** Shared by route hypotheses and Andy's actual body observer. */
final class OffDirectionConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("OFFDIRECTION",c -> OffDirectionConcept.evaluate(c.edge().from(),c.edge().to(),c.goal()),null);
    }
    static RouteConcepts.Value evaluate(BlockPos from, BlockPos to, BlockPos goal) {
        if (goal == null) return new RouteConcepts.Value(0, 0, "destination not selected; no off-direction penalty during diffusion");
        double away = RouteConcepts.awayDistance(from, to, goal);
        return new RouteConcepts.Value(Math.min(1, away), 24 * away, "sustained increase in 3D goal distance ("
            + String.format(java.util.Locale.ROOT, "%.2f", away) + " blocks)");
    }
    private OffDirectionConcept() {}
}
