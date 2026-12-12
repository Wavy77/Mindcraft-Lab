package com.wavy.andynative.conceptgrow;

import net.minecraft.util.math.BlockPos;

/** Shared by route hypotheses and Andy's actual body observer. */
final class SurfaceConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("SURFACE",c -> SurfaceConcept.evaluate(c.surface(),c.cave(),c.distance()),null);
    }
    static RouteConcepts.Value evaluate(double surface, double cave, double distance) {
        return new RouteConcepts.Value(surface, .05 * distance * (1 - Math.max(surface, cave)) * surface,
            "loaded-world surface evidence; no negative loop reward");
    }
    private SurfaceConcept() {}
}
