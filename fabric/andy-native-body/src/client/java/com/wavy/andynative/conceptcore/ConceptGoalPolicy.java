package com.wavy.andynative.conceptcore;

import java.util.List;
import java.util.Comparator;
import java.util.Random;
import java.util.function.Predicate;
import java.util.function.ToDoubleFunction;

/** Environment-independent goal dynamics. Minecraft and the grid compile this exact source. */
public final class ConceptGoalPolicy {
    public record State(double confidence, double close, double off, double stalledSeconds, boolean current) {
        public boolean reached(double minimumCoverage, double threshold) {
            return current && confidence >= minimumCoverage && close + 1e-9 >= threshold;
        }
        public double priorityPenalty() { return 24 * (1 - close) + 24 * off; }
    }

    /** Activation and locality come from the environment's recognizer, never its hidden goal coordinates. */
    public static State observe(State old, double activation, double related, double coverage,
            boolean current, boolean comparable, boolean moved, long elapsedMs) {
        long elapsed = Math.max(0, elapsedMs);
        double confidence = current ? unit(coverage) : old == null ? 0 : old.confidence() * Math.exp(-elapsed / 6000.0);
        double close = current ? unit(activation) : 0;
        comparable = comparable && current && old != null && old.current();
        double progress = comparable ? close - old.close() : 0;
        double stalled = !comparable || progress > .01 ? 0 : old.stalledSeconds() + elapsed / 1000.0;
        double regression = comparable ? Math.max(0, -progress) / Math.max(.1, old.close()) : 0;
        return new State(confidence, close, off(related, close, regression, stalled, moved), stalled, current);
    }

    public static double off(double related, double close, double regression, double stalled, boolean moved) {
        return unit((1 - unit(related)) * (1 - unit(close))
            + (moved ? .25 * unit(regression) + .15 * unit((stalled - 2) / 4) : 0));
    }

    public static double latch(double raw, double old, double decay) {
        double value = Math.max(raw, old * decay);
        return value < .005 ? 0 : value;
    }

    public static double smooth(double raw, double old, long elapsed) {
        double value = old + (raw - old) * (1 - Math.exp(-elapsed / (raw > old ? 500.0 : 1500.0)));
        return value < .005 ? 0 : value;
    }

    /** Same seeded explore/exploit choice for native getto and discrete grid branches. Sort is stable. */
    public static <T> T selectParent(List<T> frontier, ToDoubleFunction<T> priority,
            Predicate<T> hasEvidence, boolean namedGoal, Random random) {
        if (frontier.isEmpty()) throw new IllegalArgumentException("empty frontier");
        frontier.sort(Comparator.comparingDouble(priority));
        if (namedGoal) {
            boolean evidence = frontier.stream().anyMatch(hasEvidence);
            return frontier.get(!evidence || random.nextDouble() >= .8 ? random.nextInt(frontier.size()) : 0);
        }
        return frontier.get(random.nextDouble() < .8 ? 0 : random.nextInt(Math.min(12, frontier.size())));
    }

    private static double unit(double value) {
        return Double.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    }
    private ConceptGoalPolicy() {}
}
