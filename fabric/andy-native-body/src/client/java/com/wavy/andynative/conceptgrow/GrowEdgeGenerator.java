package com.wavy.andynative.conceptgrow;

import com.wavy.andynative.conceptpath.ConceptNodeGenerator;
import com.wavy.andynative.conceptpath.ConceptProbe;
import com.wavy.andynative.conceptpath.ConceptWorld;
import com.wavy.andynative.conceptpath.SkillEdgeGenerator;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Perceived travel hypotheses, not collision/support/safe-rise certificates. */
final class GrowEdgeGenerator {
    private GrowEdgeGenerator() {}
    static List<GrowEdge> connect(ConceptWorld world, ConceptNodeGenerator.Node from,
        ConceptNodeGenerator.Node to) {
        BlockPos a=from.position(), b=to.position();
        if(a.equals(b) || from.sample().confidence()<.6 || to.sample().confidence()<.6) return List.of();
        boolean horizontal=a.getX()!=b.getX() || a.getZ()!=b.getZ();
        boolean surface=from.sample().dominant()==ConceptProbe.Dominant.SURFACE
            && to.sample().dominant()==ConceptProbe.Dominant.SURFACE;
        boolean cave=from.sample().dominant()==ConceptProbe.Dominant.CAVE
            && to.sample().dominant()==ConceptProbe.Dominant.CAVE;
        if(horizontal && (surface || cave || a.getY()==b.getY())) {
            List<ConceptProbe.Sample> evidence=new ArrayList<>(); evidence.add(from.sample());
            double rise=0, descent=0; int previousY=a.getY(), changes=0;
            int count=Math.min(8,Math.max(1,(int)Math.ceil(Math.hypot(b.getX()-a.getX(),b.getZ()-a.getZ())/4)));
            for(int i=1;i<=count;i++) {
                double t=i/(double)count;
                BlockPos p=i==count ? b : new BlockPos((int)Math.round(a.getX()+t*(b.getX()-a.getX())),
                    (int)Math.round(a.getY()+t*(b.getY()-a.getY())),(int)Math.round(a.getZ()+t*(b.getZ()-a.getZ())));
                // Heightmap readings describe a trend only. No foot/head/floor inspection.
                if(surface && i<count) { BlockPos top=world.surface(p.getX(),p.getZ()); if(top!=null) p=top; }
                rise+=Math.max(0,p.getY()-previousY); descent+=Math.max(0,previousY-p.getY()); previousY=p.getY();
                var sample=i==count ? to.sample() : ConceptProbe.at(world,p);
                if(sample.confidence()<.6) return List.of();
                evidence.add(sample);
            }
            return List.of(new GrowEdge(GrowEdge.Skill.RUN,a,b,
                Set.of(),Set.of(),evidence,changes,rise,descent));
        }
        // Reuse only excavation applicability; ordinary travel never goes through this checker.
        return SkillEdgeGenerator.connect(world,from,to).stream().map(GrowEdge::excavation).toList();
    }
}
