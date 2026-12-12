package com.wavy.andynative.conceptgrow;

/** Shared by route hypotheses and Andy's actual body observer. */
final class GoingUpConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("GOINGUP",c -> RouteConcepts.slope(c.uphillLength(),.03*c.edge().rise(),"ascent activation -> ascending motor"),GrowEdge.Skill.ASCENDING);
    }
    private GoingUpConcept() {}
}
