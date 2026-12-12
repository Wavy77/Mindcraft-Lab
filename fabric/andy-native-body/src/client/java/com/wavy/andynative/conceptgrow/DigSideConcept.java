package com.wavy.andynative.conceptgrow;

import net.minecraft.util.math.BlockPos;

/** Shared by route hypotheses and Andy's actual body observer. */
final class DigSideConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("DIGSIDE",c -> DigSideConcept.evaluate(c.edge(),c.distance()),GrowEdge.Skill.DIG_SIDE);
    }
    static RouteConcepts.Value evaluate(GrowEdge edge, double distance) {
        boolean side = edge.skill() == GrowEdge.Skill.DIG_SIDE;
        return new RouteConcepts.Value(side ? 1 : 0, side ? 2 * distance : 0, "straight horizontal excavation at any bearing");
    }
    private DigSideConcept() {}
}
