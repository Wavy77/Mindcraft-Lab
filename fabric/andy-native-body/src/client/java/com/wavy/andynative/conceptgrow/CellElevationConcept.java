package com.wavy.andynative.conceptgrow;

/** Observed height variation of neighboring supporting surfaces, independent of motor execution. */
final class CellElevationConcept {
    static double evaluate(double minimum,double maximum,double departure){return Math.max(0,Math.min(1,Math.max(maximum-minimum,Math.abs(departure))/1.5));}
    private CellElevationConcept() {}
}
