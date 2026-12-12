package com.wavy.andynative.conceptgrow;

import net.minecraft.util.math.BlockPos;

/** Shared by route hypotheses and Andy's actual body observer. */
final class TunnelingConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("TUNNELING",c -> TunnelingConcept.evaluate(c.tunnel(),c.distance()),null);
    }
    static RouteConcepts.Value evaluate(boolean tunnel, double distance) {
        return new RouteConcepts.Value(tunnel ? 1 : 0, tunnel ? 5 * distance : 0,
            "compound excavation episode beyond one shaft or straight corridor");
    }
    private TunnelingConcept() {}
}
