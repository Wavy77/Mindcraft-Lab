package com.wavy.andynative.conceptgrow;

/** Surface context plus an observed supporting patch; no hypothetical sky query at the candidate. */
final class CellSurfaceConcept {
    static double evaluate(double observedSurface,boolean drySupport){return drySupport?observedSurface:0;}
    private CellSurfaceConcept() {}
}
