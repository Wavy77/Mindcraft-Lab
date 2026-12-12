package com.wavy.andynative.conceptgrow;

import java.util.List;

/** Boundaries follow the requested skill and its intended bearing. */
final class NodeBoundaryRule {
    private String previousIntent;

    List<String> observe(GrowEdge edge) {
        String intent = edge.skill().name() + (edge.direction().isEmpty() ? "" : "@" + edge.direction());
        String before = previousIntent;
        previousIntent = intent;
        return before == null || before.equals(intent)
            ? List.of()
            : List.of("motor intent: " + before + " -> " + intent);
    }
}
