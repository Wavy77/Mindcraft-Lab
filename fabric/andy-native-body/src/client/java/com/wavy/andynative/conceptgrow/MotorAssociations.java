package com.wavy.andynative.conceptgrow;

import java.util.List;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Declared motor controls, shared by preview telemetry and the opt-in executor. */
final class MotorAssociations {
    private static final Map<GrowEdge.Skill,List<String>> HELD=Map.of(
        GrowEdge.Skill.RUN,List.of("W"),
        GrowEdge.Skill.BRIDGE,List.of("SNEAK","S","USE"),
        GrowEdge.Skill.ASCENDING,List.of("W","SPRINT","JUMP"));
    private MotorAssociations() {}
    static List<String> held(GrowEdge.Skill motor) { return HELD.getOrDefault(motor,List.of()); }
    static List<String> names() { return List.of("RUN","ASCENDING","DIG_DOWN","DIG_SIDE","BRIDGE"); }

    /** One capability contract for diffusion, route handoff and execution. */
    static String unavailable(GrowEdge edge, Set<BlockPos> preserved) {
        if(edge.breaks().stream().anyMatch(preserved::contains)) return "PROTECTED_RESOURCE_IN_CONCEPT_EDITS";
        if(edge.travel()) return "";
        if(edge.skill()==GrowEdge.Skill.BRIDGE) {
            if(edge.requiredSupports().stream().anyMatch(preserved::contains)) return "PROTECTED_RESOURCE_IN_BRIDGE_PLACEMENTS";
            try { com.wavy.andynative.motor.BridgeFunction.bridge(edge.from(),edge.to()); return ""; }
            catch(IllegalArgumentException invalid) { return "INVALID_NATIVE_BRIDGE_GEOMETRY"; }
        }
        if(edge.skill()==GrowEdge.Skill.DIG_DOWN) {
            boolean valid=edge.from().getX()==edge.to().getX() && edge.from().getZ()==edge.to().getZ()
                && edge.from().getY()>edge.to().getY() && edge.breaks().stream().allMatch(p ->
                    p.getX()==edge.from().getX() && p.getZ()==edge.from().getZ()
                    && p.getY()>=edge.to().getY() && p.getY()<edge.from().getY());
            return valid ? "" : "INVALID_NATIVE_DIGDOWN_GEOMETRY";
        }
        if(edge.skill()==GrowEdge.Skill.DIG_SIDE && edge.from().getY()==edge.to().getY()
            && (edge.from().getX()==edge.to().getX() || edge.from().getZ()==edge.to().getZ())) return "";
        return "CONCEPT_MOTOR_NOT_WIRED:"+edge.skill();
    }
}
