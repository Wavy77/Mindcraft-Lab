package com.wavy.andynative.conceptgrow;

import com.wavy.andynative.conceptpath.ConceptPlan;
import com.wavy.andynative.conceptpath.ConceptProbe;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Independent conceptgrow skill contract; no changes to legacy planner skills. */
record GrowEdge(Skill skill, BlockPos from, BlockPos to, Set<BlockPos> breaks,
    Set<BlockPos> requiredSupports, List<ConceptProbe.Sample> evidence, int conceptChanges,
    double rise, double descent, String direction) {
    enum Skill { RUN, ASCENDING, BRIDGE, DIG_DOWN, DIG_UP, DIG_SIDE, DIG_STAIR_DOWN, DIG_STAIR_UP, SWIM, PLACE }
    GrowEdge(Skill skill,BlockPos from,BlockPos to,Set<BlockPos> breaks,Set<BlockPos> supports,
        List<ConceptProbe.Sample> evidence,int changes,double rise,double descent) {
        this(skill,from,to,breaks,supports,evidence,changes,rise,descent,bearing(from,to));
    }
    GrowEdge {
        from=from.toImmutable(); to=to.toImmutable(); breaks=Set.copyOf(breaks);
        requiredSupports=Set.copyOf(requiredSupports); evidence=List.copyOf(evidence);
    }
    static GrowEdge excavation(ConceptPlan.Edge edge) {
        return new GrowEdge(Skill.valueOf(edge.skill().name()),edge.from(),edge.to(),edge.breaks(),
            edge.requiredSupports(),edge.evidence(),edge.conceptChanges(),0,0);
    }
    boolean travel() { return skill==Skill.RUN || skill==Skill.ASCENDING; }
    GrowEdge withSkill(Skill motor) {
        return new GrowEdge(motor,from,to,breaks,requiredSupports,evidence,conceptChanges,rise,descent,direction);
    }
    private static String bearing(BlockPos from,BlockPos to) {
        int dx=to.getX()-from.getX(),dz=to.getZ()-from.getZ(), a=Math.abs(dx),b=Math.abs(dz);
        while(b!=0) { int t=a%b; a=b; b=t; }
        return a==0 ? "" : (dx/a)+","+(dz/a);
    }
    String command() {
        return skill==Skill.DIG_DOWN ? "digdown("+from.getY()+","+to.getY()+")"
            : skill.name().toLowerCase(Locale.ROOT)+"("+to.getX()+","+to.getY()+","+to.getZ()+")";
    }
}
