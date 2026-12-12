package com.wavy.andynative.search;

import java.util.*;
import net.minecraft.util.math.*;

/** Loaded section discovery, ordered near the origin, with a resumable cell cursor. */
final class SectionSearchCursor {
    final BlockSearch.Context context;final BlockSearch.Target target;final BlockBox bounds;
    final int radius;final boolean spherical;final List<BlockPos> sections=new ArrayList<>();
    int sectionIndex,cellIndex,sectionsSkipped,positionsExamined;boolean admitted;
    SectionSearchCursor(BlockSearch.Context context,BlockSearch.Target target,BlockBox bounds,int radius,boolean spherical) {
        this.context=context;this.target=target;this.bounds=bounds;this.radius=radius;this.spherical=spherical;
        for(int y=bounds.getMinY()>>4;y<=bounds.getMaxY()>>4;y++)for(int x=bounds.getMinX()>>4;x<=bounds.getMaxX()>>4;x++)
            for(int z=bounds.getMinZ()>>4;z<=bounds.getMaxZ()>>4;z++)sections.add(new BlockPos(x<<4,y<<4,z<<4));
        sections.sort(Comparator.comparingDouble(p->new Box(Vec3d.of(p),Vec3d.of(p.add(16,16,16))).squaredMagnitude(context.origin().toCenterPos())));
    }
    boolean done(){return sectionIndex>=sections.size();}
    BlockSearch.Observation next(long deadline,int[] budget) {
        while(!done()&&budget[0]>0&&System.nanoTime()<deadline) {
            var section=sections.get(sectionIndex);
            if(!admitted) {
                budget[0]--;
                if(!context.world().mayContain(section,target)){sectionsSkipped++;sectionIndex++;continue;}
                admitted=true;
            }
            while(cellIndex<4096&&budget[0]>0&&System.nanoTime()<deadline) {
                int i=cellIndex++;var p=section.add(i&15,(i>>8)&15,(i>>4)&15);
                if(!bounds.contains(p)||spherical&&p.getSquaredDistance(context.origin())>(long)radius*radius)continue;
                budget[0]--;positionsExamined++;
                if(!context.world().isLoaded(p))continue;
                var observation=context.world().observe(p);
                if(observation!=null&&target.matches(observation))return observation;
            }
            if(cellIndex==4096){cellIndex=0;sectionIndex++;admitted=false;}
        }
        return null;
    }
}
