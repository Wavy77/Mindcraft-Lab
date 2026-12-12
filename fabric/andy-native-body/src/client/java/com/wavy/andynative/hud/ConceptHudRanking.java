package com.wavy.andynative.hud;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Rank actual fresh observations; only screen positions interpolate, never activation values or rank. */
public final class ConceptHudRanking {
    static final long REORDER_NANOS = 200_000_000L;
    private record Motion(double from, int target, long start) {
        double at(long now) {
            double t = Math.max(0, Math.min(1, (now - start) / (double) REORDER_NANOS));
            double ease = t * t * (3 - 2 * t);
            return from + (target - from) * ease;
        }
    }
    private final Map<String, Motion> positions = new HashMap<>();

    public static List<ConceptHudState.Meter> topFour(ConceptHudState state, long now) {
        return state.meters().stream().filter(m -> m.fresh(now) && Double.isFinite(m.value())
                && m.value() >= 0 && m.value() <= 1)
            .sorted(Comparator.comparingDouble(ConceptHudState.Meter::value).reversed()
                .thenComparing(ConceptHudState.Meter::id))
            .limit(4).toList();
    }
    public void clear() { positions.clear(); }
    double slot(String id, int rank, long now) {
        var before = positions.get(id);
        if (before == null) before = new Motion(rank, rank, now);
        else if (before.target() != rank) before = new Motion(before.at(now), rank, now);
        positions.put(id, before);
        return before.at(now);
    }
    void retain(List<ConceptHudState.Meter> meters) {
        positions.keySet().retainAll(meters.stream().map(ConceptHudState.Meter::id).toList());
    }
}
