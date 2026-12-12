package com.wavy.andynative.conceptgrow;

/** Strong for observed nearby missing/lower support. Unknown neighbors stay unknown. */
final class CellEdgeConcept {
    static double evaluate(double nearestDrop){return Double.isFinite(nearestDrop)?Math.max(0,Math.min(1,(4-nearestDrop)/3)):0;}
    private CellEdgeConcept() {}
}
