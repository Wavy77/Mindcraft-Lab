package com.wavy.andynative.conceptgrow;

import net.minecraft.util.math.BlockPos;

/** Shared by route hypotheses and Andy's actual body observer. */
final class BridgeConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("BRIDGE",c -> BridgeConcept.evaluate(c.edge()),GrowEdge.Skill.BRIDGE);
    }
    static RouteConcepts.Value evaluate(GrowEdge edge) {
        boolean bridge=edge.skill()==GrowEdge.Skill.BRIDGE;
        return new RouteConcepts.Value(bridge ? 1 : 0,bridge ? com.wavy.andynative.motor.BridgeFunction.PLACEMENT_COST*edge.requiredSupports().size() : 0,
            "0.5 per missing support; ordinary travel work is charged separately");
    }
    private BridgeConcept() {}
}
