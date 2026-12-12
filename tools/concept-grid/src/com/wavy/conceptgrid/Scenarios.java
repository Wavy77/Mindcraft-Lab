package com.wavy.conceptgrid;

import java.util.List;
import com.wavy.conceptgrid.GridWorld.*;

public final class Scenarios {
    public record Scenario(String id,String title,String expected,GridWorld world,Pose start,boolean vanish) {}
    public static final List<String> IDS=List.of("open","behind","detour","two","occluded","absent","vanish","already_close","narrow");
    public static Scenario named(String id) {
        var w=new GridWorld();var start=new Pose(2,7,0);String title,expected="succeeded";boolean vanish=false;
        switch(id) {
            case "open" -> {title="Visible Gaussian tree";w.add(new Blob(11.5,7.5,1.1,1));}
            case "behind" -> {title="Tree behind the agent";w.add(new Blob(11.5,7.5,1.1,1));start=start.turn(2);}
            case "detour" -> {title="Wall with a southern passage";w.add(new Blob(11.5,7.5,1.1,1));for(int y=0;y<11;y++)w.wall(7,y,true);}
            case "two" -> {title="Two separate trees";w.add(new Blob(11.5,4.5,1,1));w.add(new Blob(10.5,11.5,1.2,1));}
            case "occluded" -> {title="Tree sealed behind a wall";w.add(new Blob(12.5,7.5,.7,1));for(int y=0;y<15;y++)w.wall(8,y,true);expected="exhausted";}
            case "absent" -> {title="No tree";expected="exhausted";}
            case "vanish" -> {title="Tree disappears after planning";w.add(new Blob(11.5,7.5,1.1,1));vanish=true;expected="failed";}
            case "already_close" -> {title="Fresh evidence at the starting cell";w.add(new Blob(2.5,7.5,1.1,1));}
            case "narrow" -> {title="Narrow Gaussian recognition pattern";w.add(new Blob(11.5,7.5,.5,1));}
            default -> throw new IllegalArgumentException("Unknown scenario: "+id);
        }
        return new Scenario(id,title,expected,w,start,vanish);
    }
    private Scenarios() {}
}
