package com.wavy.andynative.replay;

/**
 * Factual source-fluid classification. This type deliberately contains no
 * retry/fallback/failure policy; the symbolic replay coordinator owns those
 * decisions.
 */
public record SourceFluidObservation(
    Kind kind,
    String expectedFluid,
    String observedFluid,
    boolean still
) {
    public enum Kind {
        VALID_SOURCE,
        FLOWING_EXPECTED_FLUID,
        DIFFERENT_FLUID,
        NO_FLUID,
        INVALID_EXPECTATION
    }

    public boolean validSource() {
        return kind == Kind.VALID_SOURCE;
    }

    public static SourceFluidObservation classify(
        String expectedFluid,
        String observedFluid,
        boolean still
    ) {
        String expected = normalize(expectedFluid);
        String observed = normalize(observedFluid);
        if (!("water".equals(expected) || "lava".equals(expected))) {
            return new SourceFluidObservation(Kind.INVALID_EXPECTATION, expected, observed, still);
        }
        if (observed.isBlank()) {
            return new SourceFluidObservation(Kind.NO_FLUID, expected, observed, still);
        }
        if (!expected.equals(observed)) {
            return new SourceFluidObservation(Kind.DIFFERENT_FLUID, expected, observed, still);
        }
        return new SourceFluidObservation(
            still ? Kind.VALID_SOURCE : Kind.FLOWING_EXPECTED_FLUID,
            expected,
            observed,
            still
        );
    }

    private static String normalize(String identifier) {
        if (identifier == null) return "";
        int separator = identifier.indexOf(':');
        return separator < 0 ? identifier : identifier.substring(separator + 1);
    }
}
