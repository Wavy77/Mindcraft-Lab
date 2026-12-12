package com.wavy.andynative.conceptgrow;

import net.minecraft.util.math.BlockPos;

/** Shared by route hypotheses and Andy's actual body observer. */
final class DigDownConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("DIGDOWN",c -> DigDownConcept.evaluate(c.edge(),c.previous(),c.distance()),GrowEdge.Skill.DIG_DOWN);
    }
    static RouteConcepts.Value evaluate(GrowEdge edge, GrowEdge previous, double distance) {
        boolean down = edge.skill() == GrowEdge.Skill.DIG_DOWN;
        int descent = edge.from().getY() - edge.to().getY();
        if (down && previous != null && previous.skill() == edge.skill() && previous.to().equals(edge.from()))
            descent += previous.from().getY() - previous.to().getY();
        return new RouteConcepts.Value(down ? Math.min(1,descent/2.0) : 0, down ? .1 * distance : 0,
            "sustained same-column descent; low preference cost");
    }
    private DigDownConcept() {}
}
