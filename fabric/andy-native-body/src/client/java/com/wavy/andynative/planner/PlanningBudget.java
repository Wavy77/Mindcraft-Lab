package com.wavy.andynative.planner;

/** Shared client-thread allowance; urgent control still runs every tick. */
public final class PlanningBudget {
    private static long deadline = Long.MAX_VALUE;
    private PlanningBudget() {}

    public static void beginTick() {
        deadline = System.nanoTime() + 4_000_000L;
    }

    public static long deadline() { return deadline; }
}
