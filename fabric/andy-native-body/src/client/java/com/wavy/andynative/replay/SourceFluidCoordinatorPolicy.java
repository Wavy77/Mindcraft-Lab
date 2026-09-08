package com.wavy.andynative.replay;

/** Pure policy boundary between factual fluid observations and replay state. */
public final class SourceFluidCoordinatorPolicy {
    public enum Decision {
        USE_RECORDED_TARGET,
        USE_FALLBACK,
        WAIT,
        FAIL_INVALID_EXPECTATION,
        FAIL_EXHAUSTED
    }

    private SourceFluidCoordinatorPolicy() {
    }

    public static Decision decide(
        SourceFluidObservation observation,
        boolean fallbackAllowed,
        boolean fallbackAvailable,
        boolean deadlineExpired
    ) {
        if (observation.validSource()) return Decision.USE_RECORDED_TARGET;
        if (observation.kind() == SourceFluidObservation.Kind.INVALID_EXPECTATION) {
            return Decision.FAIL_INVALID_EXPECTATION;
        }
        if (fallbackAllowed && fallbackAvailable) return Decision.USE_FALLBACK;
        return deadlineExpired ? Decision.FAIL_EXHAUSTED : Decision.WAIT;
    }
}
