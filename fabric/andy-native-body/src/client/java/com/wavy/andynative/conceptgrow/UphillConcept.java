package com.wavy.andynative.conceptgrow;

/** Shared by route hypotheses and Andy's actual body observer. */
final class UphillConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("UPHILL",c -> RouteConcepts.slope(c.uphillLength(),.02*c.edge().rise(),"ascending travel episode"),null);
    }
    private UphillConcept() {}
}
