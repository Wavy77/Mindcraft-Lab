package com.wavy.andynative.conceptgrow;

import net.minecraft.util.math.BlockPos;

/** Shared by route hypotheses and Andy's actual body observer. */
final class SwitchMotorConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("SWITCHMOTOR",c -> SwitchMotorConcept.evaluate(c.edge(),c.previous()),null);
    }
    static RouteConcepts.Value evaluate(GrowEdge edge, GrowEdge previous) {
        boolean changed = previous != null && previous.skill() != edge.skill();
        return new RouteConcepts.Value(changed ? 1 : 0, changed ? 1.5 : 0, "actual skill family changes; node creation alone is free");
    }
    private SwitchMotorConcept() {}
}
