package com.wavy.andynative.hud;

import java.util.*;

/** Keep internal experience concepts in their own columns, including on short viewports. */
public final class ConceptHudLayout {
    public record Placement(float scale,int x,int top,int width,int bottom,List<Column> columns) {}
    public static Placement fit(List<ConceptHudState.Meter> meters,int screenWidth,int bottom,int minimumTop,int labelWidth) {
        return fit(meters,screenWidth,bottom,minimumTop,labelWidth,false);
    }
    public static Placement fitTopFour(List<ConceptHudState.Meter> meters,int screenWidth,int bottom,int minimumTop,int labelWidth) {
        return fit(meters,screenWidth,bottom,minimumTop,labelWidth,true);
    }
    private static Placement fit(List<ConceptHudState.Meter> meters,int screenWidth,int bottom,int minimumTop,int labelWidth,boolean ranked) {
        for(int step=20;step>=3;step--) {
            float scale=step/20f;
            int logicalWidth=(int)Math.floor(screenWidth/scale),logicalBottom=(int)Math.floor(bottom/scale);
            int rows=(logicalBottom-(int)Math.ceil(minimumTop/scale)-12)/11;
            if(rows<1)continue;
            if(ranked && rows<meters.size())continue;
            var columns=ranked ? meters.isEmpty() ? List.<Column>of() : List.of(new Column("top 4",meters)) : columns(meters,rows);
            if(columns.isEmpty())return new Placement(scale,3,logicalBottom,0,logicalBottom,columns);
            int width=Math.min(labelWidth+134,(logicalWidth-8)/columns.size());
            if(width<labelWidth+68)continue;
            int actualRows=columns.stream().mapToInt(c->c.meters().size()).max().orElse(1);
            return new Placement(scale,Math.max(3,(logicalWidth-width*columns.size())/2),logicalBottom-actualRows*11,width,logicalBottom,columns);
        }
        // A viewport shorter than the fixed motor panel has no room for more overlays.
        return new Placement(1,3,bottom,0,bottom,List.of());
    }
    public record Column(String group,List<ConceptHudState.Meter> meters) {
        public Column { meters=List.copyOf(meters); }
    }
    public static List<Column> columns(List<ConceptHudState.Meter> meters,int maxRows) {
        maxRows=Math.max(1,maxRows);
        var groups=new LinkedHashMap<String,List<ConceptHudState.Meter>>();
        for(String name:List.of("observed","internal"))groups.put(name,new ArrayList<>());
        for(var meter:meters)groups.computeIfAbsent(meter.group(),key->new ArrayList<>()).add(meter);
        var result=new ArrayList<Column>();
        for(var entry:groups.entrySet())for(int i=0;i<entry.getValue().size();i+=maxRows)
            result.add(new Column(entry.getKey(),entry.getValue().subList(i,Math.min(i+maxRows,entry.getValue().size()))));
        return List.copyOf(result);
    }
}
