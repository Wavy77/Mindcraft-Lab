package com.wavy.andynative.conceptgrow;

/** Goal completion uses current regional evidence, never a remembered activation. */
final class CloseConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("CLOSE", c -> new RouteConcepts.Value(0,0,"no active goal observation"),null);
    }
    static double activation(ConceptAttention.State attention) {
        return attention == null || !attention.current() ? 0 : attention.close();
    }
    private CloseConcept() {}
}
