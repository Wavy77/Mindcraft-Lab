package com.wavy.andynative.conceptgrow;

/** Goal-related perceptual activation inhibits OFF immediately. No goal means no OFF. */
final class OffConcept {
    static ConceptModel.Definition definition() {
        return new ConceptModel.Definition("OFF", c -> new RouteConcepts.Value(0,0,"no active goal"),null);
    }
    static double activation(ConceptAttention.State attention) { return attention == null ? 0 : attention.off(); }
    static double evaluate(double related,double close,double regression,double stalled,boolean moved) {
        return com.wavy.andynative.conceptcore.ConceptGoalPolicy.off(related,close,regression,stalled,moved);
    }
    static double cost(ConceptAttention.State attention,com.google.gson.JsonObject view,double distance) {
        if(attention==null)return 0;
        double related=SpatialConcept.named(attention.concept()).activation(view.getAsJsonObject("features"));
        double baseline=evaluate(related,attention.close(),0,0,false);
        // Lack of recognition guides attention but is not excavation/work charged at every meter.
        return 24*Math.max(0,attention.off()-baseline)*distance;
    }
    private static double unit(double v) { return Double.isFinite(v)?Math.max(0,Math.min(1,v)):0; }
    private OffConcept() {}
}
