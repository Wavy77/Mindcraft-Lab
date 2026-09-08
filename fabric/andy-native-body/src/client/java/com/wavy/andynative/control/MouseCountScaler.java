package com.wavy.andynative.control;

public final class MouseCountScaler {
    private MouseCountScaler() {
    }

    public static ScaledDelta scale(
        double rawDx,
        double rawDy,
        double configuredSensitivity,
        boolean invertX,
        boolean invertY
    ) {
        double sensitivity = configuredSensitivity * 0.6000000238418579 + 0.20000000298023224;
        double multiplier = sensitivity * sensitivity * sensitivity * 8.0;
        double dx = rawDx * multiplier * (invertX ? -1.0 : 1.0);
        double dy = rawDy * multiplier * (invertY ? -1.0 : 1.0);
        return new ScaledDelta(dx, dy);
    }

    public static double rawCountsForDegrees(double degrees, double configuredSensitivity) {
        double sensitivity = configuredSensitivity * 0.6000000238418579 + 0.20000000298023224;
        double degreesPerCount = sensitivity * sensitivity * sensitivity * 8.0 * 0.15;
        return degrees / degreesPerCount;
    }

    /** Converts a desired camera rotation into the physical mouse counts that
     * produce it, compensating for the configured axis inversion. */
    public static double rawCountsForDegrees(
        double degrees,
        double configuredSensitivity,
        boolean inverted
    ) {
        double counts = rawCountsForDegrees(degrees, configuredSensitivity);
        return inverted ? -counts : counts;
    }

    public record ScaledDelta(double dx, double dy) {
    }
}
