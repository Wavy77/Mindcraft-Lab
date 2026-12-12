package com.wavy.andynative.conceptgrow;

import net.minecraft.util.math.BlockPos;

/** Shared by route hypotheses and Andy's actual body observer. */
final class CaveConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("CAVE",c -> CaveConcept.evaluate(c.surface(),c.cave(),c.distance()),null);
    }
    static RouteConcepts.Value evaluate(double surface, double cave, double distance) {
        return new RouteConcepts.Value(cave, .05 * distance * (1 - Math.max(surface, cave)) * cave,
            "loaded-world cave evidence; alternative cheap travel context");
    }
    private CaveConcept() {}
}
