package com.wavy.andynative.conceptcore;

/** Permissive preference over observed local ground; the motor still checks each exposed layer. */
public final class DigWorksitePolicy {
    public static final double SURFACE_MIN=.5, MAX_EDGE=.65, MIN_KNOWN=.5, THRESHOLD=.55;
    public record Assessment(double score,boolean eligible,String reason) {}
    public static Assessment evaluate(double surface,double cave,double edge,double elevation,double known,boolean drySupport) {
        double score=unit(surface)*(1-.75*unit(edge))*(1-.2*unit(elevation))*(1-.1*unit(cave));
        boolean eligible=drySupport&&known>=MIN_KNOWN&&surface>=SURFACE_MIN&&edge<MAX_EDGE&&score>=THRESHOLD;
        return new Assessment(score,eligible,!drySupport?"no observed dry ground":known<MIN_KNOWN?"insufficient local support evidence":
            surface<SURFACE_MIN?"surface evidence weak":edge>=MAX_EDGE?"strong nearby edge":eligible?"surface with low edge activation":"worksite preference below threshold");
    }
    private static double unit(double v){return Double.isFinite(v)?Math.max(0,Math.min(1,v)):0;}
    private DigWorksitePolicy() {}
}
