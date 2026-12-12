package com.wavy.andynative.conceptgrow;

import com.wavy.andynative.conceptpath.ConceptNodeGenerator;
import com.wavy.andynative.conceptpath.ConceptProbe;
import com.wavy.andynative.conceptpath.ConceptWorld;
import com.wavy.andynative.conceptpath.SkillEdgeGenerator;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Macro travel perception with shared body-corridor and excavation applicability. */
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
        if (a.getY()==b.getY() && (a.getX()==b.getX() || a.getZ()==b.getZ()) && world.support(a.down())) {
            int length=Math.abs(b.getX()-a.getX())+Math.abs(b.getZ()-a.getZ());
            if(length<=32) {
                var placements=new java.util.LinkedHashSet<BlockPos>();
                boolean clear=SkillEdgeGenerator.clearTravelBody(world,a,b);
                for(int i=1;i<=length && clear;i++) {
                    var p=a.add(Integer.signum(b.getX()-a.getX())*i,0,Integer.signum(b.getZ()-a.getZ())*i);
                    if(!world.support(p.down())) {
                        BlockPos top=surface ? world.surface(p.getX(),p.getZ()) : null;
                        // A supported valley already has a surface RUN route;
                        // bridge applies to absent support, not every change in height.
                        if(top!=null && top.getY()<a.getY() && world.support(top.down())) { clear=false; break; }
                        if(!world.placeable(p.down())) { clear=false; break; }
                        placements.add(p.down());
                    }
                }
                if(clear && !placements.isEmpty()) return List.of(new GrowEdge(GrowEdge.Skill.BRIDGE,a,b,
                    Set.of(),placements,List.of(from.sample(),to.sample()),0,0,0));
            }
        }
        if(horizontal && (surface || cave || a.getY()==b.getY())) {
            List<ConceptProbe.Sample> evidence=new ArrayList<>(); evidence.add(from.sample());
            double rise=0, descent=0; int previousY=a.getY(), changes=0;
            // The diffusion candidate and its concept trace consume the same terrain profile.
            // Dense observations feed scoring and motor selection between route nodes.
            int count=Math.max(Math.abs(b.getX()-a.getX()),Math.abs(b.getZ()-a.getZ()));
            BlockPos previous=a;
            for(int i=1;i<=count;i++) {
                double t=i/(double)count;
                BlockPos p=i==count ? b : new BlockPos((int)Math.round(a.getX()+t*(b.getX()-a.getX())),
                    (int)Math.round(a.getY()+t*(b.getY()-a.getY())),(int)Math.round(a.getZ()+t*(b.getZ()-a.getZ())));
                if(surface && i<count) { BlockPos top=world.surface(p.getX(),p.getZ()); if(top!=null) p=top; }
                else if(!surface && i<count) {
                    // A cave's roof is not its walking surface. Observe a local step in
                    // the current corridor rather than consulting the world's heightmap.
                    p=new BlockPos(p.getX(),previous.getY(),p.getZ());
                    if(world.support(p) && world.passable(p.up()) && world.passable(p.up(2))) p=p.up();
                }
                // The requested endpoint keeps its coordinate contract, but its Y is
                // not terrain evidence. Empty space cannot supply a final uphill step.
                // Collisionless plants are passable, not support for an ascent.
                if(i==count && p.getY()>previous.getY() && !world.support(p.down())) return List.of();
                if(!SkillEdgeGenerator.clearTravelBody(world,previous,p))
                    return SkillEdgeGenerator.connect(world,from,to).stream().map(GrowEdge::excavation).toList();
                previous=p;
                rise+=Math.max(0,p.getY()-previousY); descent+=Math.max(0,previousY-p.getY()); previousY=p.getY();
                var sample=i==count ? to.sample() : ConceptProbe.at(world,p);
                if(sample.confidence()<.6) return List.of();
                evidence.add(sample);
            }
            // A level gap needs the bridge motor. Do not label an unsupported
            // crossing as RUN just because its body corridor is empty.
            if(a.getY()==b.getY() && rise==0 && descent==0 && !levelSupported(world,a,b))
                return SkillEdgeGenerator.connect(world,from,to).stream().map(GrowEdge::excavation).toList();
            return List.of(new GrowEdge(GrowEdge.Skill.RUN,a,b,
                Set.of(),Set.of(),evidence,changes,rise,descent));
        }
        // Reuse the same applicability checker for excavation and blocked travel.
        return SkillEdgeGenerator.connect(world,from,to).stream().map(GrowEdge::excavation).toList();
    }
    private static boolean levelSupported(ConceptWorld world,BlockPos a,BlockPos b) {
        int n=Math.max(Math.abs(b.getX()-a.getX()),Math.abs(b.getZ()-a.getZ()));
        for(int i=1;i<=n;i++) {
            var p=new BlockPos((int)Math.round(a.getX()+i/(double)n*(b.getX()-a.getX())),a.getY(),
                (int)Math.round(a.getZ()+i/(double)n*(b.getZ()-a.getZ())));
            if(!world.support(p.down())) return false;
        }
        return true;
    }
}
