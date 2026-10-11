package com.wavy.andynative.conceptgrow;

import java.util.List;
import java.util.Map;

/** Declared motor controls, shared by preview telemetry and the opt-in executor. */
final class MotorAssociations {
    private static final Map<GrowEdge.Skill,List<String>> HELD=Map.of(
        GrowEdge.Skill.RUN,List.of("W"),
        GrowEdge.Skill.ASCENDING,List.of("W","SPRINT","JUMP"));
    private MotorAssociations() {}
    static List<String> held(GrowEdge.Skill motor) { return HELD.getOrDefault(motor,List.of()); }
}
