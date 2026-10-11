package com.wavy.andynative.planner;

import java.util.LinkedHashMap;
import net.minecraft.util.math.BlockPos;

/** Attempt-local failures expire, and changed geometry/capabilities invalidate them. */
final class TransitionFailureMemory {
    record Edge(BlockPos from, BlockPos to, VoxelRoutePlanner.Move move) {}
    private record Failure(long signature, long expires) {}
    private final LinkedHashMap<Edge, Failure> failures = new LinkedHashMap<>();

    void record(Edge edge, long signature, long now) {
        if (failures.size() >= 64) failures.remove(failures.keySet().iterator().next());
        failures.put(edge, new Failure(signature, now + 10_000_000_000L));
    }

    boolean allows(Edge edge, long signature, long now) {
        Failure failure = failures.get(edge);
        if (failure == null) return true;
        if (failure.signature != signature || now >= failure.expires) {
            failures.remove(edge);
            return true;
        }
        return false;
    }

    void clear() { failures.clear(); }
    boolean contains(Edge edge) { return failures.containsKey(edge); }
    int size() { return failures.size(); }
}
