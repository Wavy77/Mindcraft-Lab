package com.wavy.andynative.hud;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import org.junit.jupiter.api.Test;

class ConceptGrowHudLayoutTest {
    @Test void footerAndBackplateFollowEveryRouteConceptIncludingTreeAndLavaPool() {
        for(int count:List.of(0,12,16,29,64)) {
            var p=ConceptGrowHudLayout.standard(960,540,count,false);
            int lastRowBottom=count==0?48:50+(count-1)*11+9;
            assertTrue(p.footerY()>lastRowBottom,"footer after "+count+" rows");
            assertTrue(p.legendY()>=p.footerY()+12);
            assertTrue(p.height()>p.legendY()+9);
        }
    }
    @Test void routePanelsFitBesideMotorHudAtDifferentGuiScalesAndStayInsideViewport() {
        for(int[] size:List.of(new int[]{320,240},new int[]{426,240},new int[]{640,360},new int[]{960,540},new int[]{1920,1080})) {
            for(int count:List.of(12,16,29,64)) {
                var p=ConceptGrowHudLayout.standard(size[0],size[1],count,true);
                assertTrue(p.right()<=MotorStateHud.originX(size[0])-8);
                assertTrue(p.x()>=3);assertTrue(p.bottom()<=size[1]*.6+1);
                assertTrue(p.scale()>0 && p.scale()<=1);
            }
        }
    }
    @Test void observedAndInternalMetersStayBelowRouteAndMotorPanelsWithoutLosingRows() {
        var meters=new ArrayList<ConceptHudState.Meter>();
        for(int i=0;i<30;i++)meters.add(new ConceptHudState.Meter("C"+i,"CONCEPT",0,.5,1,true,Long.MAX_VALUE,i<26?"observed":"internal"));
        for(int[] size:List.of(new int[]{320,240},new int[]{426,240},new int[]{640,360},new int[]{960,540})) {
            var route=ConceptGrowHudLayout.standard(size[0],size[1],16,true);
            int top=Math.max(route.bottom(),MotorStateHud.bottom())+8;
            var p=ConceptHudLayout.fit(meters,size[0],size[1]-44,top,72);
            assertEquals(30,p.columns().stream().mapToInt(c->c.meters().size()).sum());
            assertTrue((p.top()-12)*p.scale()>=top-1);
            assertTrue((p.x()+p.width()*p.columns().size())*p.scale()<=size[0]);
            assertTrue(p.bottom()*p.scale()<=size[1]-44);
            assertTrue(p.columns().stream().allMatch(c->c.meters().stream().allMatch(m->m.group().equals(c.group()))));
        }
    }
}
