package com.wavy.conceptgrid;

import com.wavy.andynative.conceptcore.AlignmentPolicy;

/** Reduced 1x15 adapter: derives a bearing only from visible ray responses. No blob access. */
public final class GridCellAlignment {
    public static AlignmentPolicy.Signal observe(GridWorld.Observation observation,double baseOff,boolean interrupted) {
        double x=0,y=0,mass=0;
        var rays=observation.rays();
        // Select a contiguous support lobe before computing its bearing, rather than averaging disjoint peaks.
        int bestStart=-1,bestEnd=-1;double bestMass=0;
        for(int i=0;i<rays.size();) {
            if(rays.get(i).value()<=0){i++;continue;}
            int start=i;double sum=0;while(i<rays.size()&&rays.get(i).value()>0)sum+=rays.get(i++).value();
            if(sum>bestMass){bestMass=sum;bestStart=start;bestEnd=i;}
        }
        for(int i=Math.max(0,bestStart);i<bestEnd;i++) {
            double angle=-GridWorld.FOV/2+GridWorld.FOV*i/Math.max(1,rays.size()-1);
            double weight=rays.get(i).value();x+=weight*Math.cos(angle);y+=weight*Math.sin(angle);mass+=weight;
        }
        return AlignmentPolicy.evaluate(baseOff,observation.coverage(),Math.toDegrees(Math.atan2(y,x)),0,mass>0,interrupted);
    }
    private GridCellAlignment() {}
}
