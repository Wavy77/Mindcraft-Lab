package com.wavy.andynative.conceptcore;

/** Pure observed-bearing feedback, shared by native vision and the reduced grid adapter. */
public final class AlignmentPolicy {
    public static final double DEADBAND_DEGREES=3, SATURATION_DEGREES=60, GAIN=.5;
    public static final double SWITCH_MARGIN=.08;
    public static final long SWITCH_PERSISTENCE_MS=350;
    public record Signal(double yawError,double pitchError,double penalty,double off,boolean available) {}
    public static double wrap(double degrees) {return ((degrees+180)%360+360)%360-180;}
    public static Signal evaluate(double baseOff,double confidence,double yawError,double pitchError,boolean available,boolean interrupted) {
        if(!available || !Double.isFinite(yawError+pitchError+confidence))return new Signal(0,0,0,unit(baseOff),false);
        double error=Math.hypot(wrap(yawError),pitchError);
        double penalty=interrupted?0:unit(confidence)*unit((error-DEADBAND_DEGREES)/(SATURATION_DEGREES-DEADBAND_DEGREES));
        return new Signal(wrap(yawError),pitchError,penalty,penalty==0?unit(baseOff):1-(1-unit(baseOff))*(1-GAIN*penalty),true);
    }
    public static boolean materiallyBetter(double challenger,double incumbent) {return challenger-incumbent>=SWITCH_MARGIN;}
    private static double unit(double v) {return Double.isFinite(v)?Math.max(0,Math.min(1,v)):0;}
    private AlignmentPolicy() {}
}
