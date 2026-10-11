package com.wavy.andynative.task;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Count distinct emergency ownership changes, rather than every paused tick. */
final class WaterSafetyPatchFailures {
    static final int MAX_TAKEOVERS = 3;
    private final Map<String, Integer> takeovers = new HashMap<>();
    private final Set<String> rejected = new HashSet<>();
    private boolean active;
    private String pending = "";

    void observe(boolean safetyActive, String approachPatch) {
        if (safetyActive && !active && approachPatch != null && !approachPatch.isBlank()
            && takeovers.merge(approachPatch, 1, Integer::sum) >= MAX_TAKEOVERS
            && rejected.add(approachPatch)) pending = approachPatch;
        active = safetyActive;
    }

    String consumeRejected() {
        String result = pending;
        pending = "";
        return result;
    }

    boolean rejected(String patch) { return rejected.contains(patch); }
    int count(String patch) { return takeovers.getOrDefault(patch, 0); }
    int rejectedCount() { return rejected.size(); }
    void reset() {
        takeovers.clear();
        rejected.clear();
        active = false;
        pending = "";
    }
}
