package com.wavy.andynative.planner;

/** Semantic properties requested by a scaffold consumer. */
public record ScaffoldRequirement(
    boolean requireSolidSupport,
    boolean allowGravity,
    boolean allowFlammable
) {
    public static final ScaffoldRequirement ROUTE_DEFAULT =
        new ScaffoldRequirement(true, true, true);
    public static final ScaffoldRequirement PORTAL_SAFE =
        new ScaffoldRequirement(true, false, false);
}
