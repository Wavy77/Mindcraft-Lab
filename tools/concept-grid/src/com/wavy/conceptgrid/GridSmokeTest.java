package com.wavy.conceptgrid;

import com.wavy.andynative.conceptcore.ConceptGoalPolicy;
import com.wavy.conceptgrid.GridWorld.*;
import java.util.*;

/** Dependency-free regression suite. Failures exit nonzero; no Java -ea flag needed. */
public final class GridSmokeTest {
    private static int passed;
    private static void check(boolean value,String message){if(!value)throw new AssertionError(message);passed++;}
    private static GridSimulation run(String id,long seed,int slice) {
        var s=Scenarios.named(id);var sim=new GridSimulation(s.world(),s.start(),seed,s.vanish());
        for(int i=0;i<10000&&sim.running();i++)sim.advance(slice);
        check(!sim.running(),id+" must terminate");return sim;
    }
    public static void main(String[] args) throws Exception {
        var leftRays=new ArrayList<Ray>();var rightRays=new ArrayList<Ray>();
        for(int i=0;i<15;i++){leftRays.add(new Ray(i==2?.5:0,0,0));rightRays.add(new Ray(i==12?.5:0,0,0));}
        var leftObservation=new Observation(leftRays,.5/15,1,new Bounds(0,0,1,1));
        var rightObservation=new Observation(rightRays,.5/15,1,new Bounds(0,0,1,1));
        var leftAlignment=GridCellAlignment.observe(leftObservation,.4,false);
        var rightAlignment=GridCellAlignment.observe(rightObservation,.4,false);
        check(leftAlignment.yawError()<0&&rightAlignment.yawError()>0,"Grid bearing follows observed vector cells");
        check(Math.abs(leftAlignment.off()-rightAlignment.off())<1e-9,"Symmetric evidence has symmetric alignment OFF");
        check(leftObservation.activation()==rightObservation.activation(),"Alignment does not change Gaussian recognition");
        check(GridCellAlignment.observe(leftObservation,.4,true).off()==.4,"Grid interruption suppresses alignment penalty");
        for(var id:Scenarios.IDS) {
            var sim=run(id,42,100);var scenario=Scenarios.named(id);
            check(sim.state().equals(scenario.expected()),id+": expected "+scenario.expected()+", got "+sim.state());
            for(var frame:sim.frames()) {
                if(frame.vision().rays().size()!=15)throw new AssertionError("Vision must remain 1x15");
                if(!Double.isFinite(frame.tree())||frame.tree()<0||frame.tree()>1)throw new AssertionError("TREE must be a bounded scalar");
                if(!scenario.world().traversable(frame.agent()))throw new AssertionError("Agent crossed a wall");
                if(frame.phase().equals("succeeded")&&!frame.attention().reached(.6,.45))throw new AssertionError("Success must be fresh");
            }
            System.out.println("PASS "+id+" -> "+sim.state()+" ("+sim.expanded()+" expansions)");
        }
        var a=run("detour",42,1);var b=run("detour",42,100);
        check(a.frames().equals(b.frames()),"Cooperative slices must preserve exact seeded traces");
        check(a.route().equals(b.route()),"Same seed and world must reproduce the route");
        var absent=run("absent",42,100);
        check(absent.frames().stream().allMatch(f->f.tree()==0&&!f.attention().reached(.6,.45)),"Empty world cannot invent activation");
        var scenario=Scenarios.named("open");var sim=new GridSimulation(scenario.world(),scenario.start(),42,false);
        var before=sim.frames();sim.advance(0);check(before.equals(sim.frames()),"Zero budget must not mutate history");
        sim.advance(3);sim.cancel();var cancelled=sim.frames();sim.advance(100);
        check(sim.state().equals("cancelled")&&sim.frames().equals(cancelled),"Cancellation must stop work");
        var old=ConceptGoalPolicy.observe(null,.8,.8,1,true,false,false,0);
        check(old.reached(.6,.45),"Fresh strong scalar must complete");
        var gone=ConceptGoalPolicy.observe(old,0,0,0,false,false,true,500);
        check(gone.close()==0&&!gone.reached(.6,.45)&&gone.off()==1,"Stale memory cannot complete");
        check(ConceptGoalPolicy.latch(0,.8,Math.exp(-.5/1.5))>0,"Recognition memory may survive lost evidence");
        var nearer=ConceptGoalPolicy.observe(old,.9,.9,1,true,true,true,500);
        var farther=ConceptGoalPolicy.observe(old,.4,.4,1,true,true,true,500);
        check(nearer.off()<farther.off(),"Regressing evidence must affect OFF");
        check(old.close()==.8,"Sibling histories must not mutate their parent");
        var different=ConceptGoalPolicy.observe(old,.1,.1,1,true,false,true,500);
        check(different.stalledSeconds()==0,"Different observed region resets progress comparison");
        check(!ConceptGoalPolicy.observe(null,.9,.9,.1,true,false,false,0).reached(.6,.45),"Low confidence cannot finish");
        var w=Scenarios.named("open").world();var view=w.observe(new Pose(2,7,0));
        check(view.rays().size()==15&&Math.abs(view.activation()-view.rays().stream().mapToDouble(Ray::value).average().orElseThrow())<1e-12,"TREE scalar must derive from the vision vector");
        check(w.observe(new Pose(9,7,0)).activation()>view.activation(),"Approach must change honest Gaussian observations");
        var block=new GridWorld();block.add(new Blob(10.5,7.5,.5,1));for(int y=0;y<15;y++)block.wall(5,y,true);
        check(block.observe(new Pose(2,7,0)).activation()==0,"Opaque walls must block activation");
        check(run("already_close",42,1).route().size()==1,"Already close needs no movement");
        var plateau=ConceptGoalPolicy.observe(null,.2,.2,1,true,false,false,0);
        double initialOff=plateau.off();
        for(int i=0;i<7;i++)plateau=ConceptGoalPolicy.observe(plateau,.2,.2,1,true,true,true,1000);
        check(plateau.off()>initialOff&&!plateau.reached(.6,.45),"Moving without perceptual progress accumulates stall penalty");
        var stationary=ConceptGoalPolicy.observe(plateau,.2,.2,1,true,true,false,1000);
        check(Math.abs(stationary.off()-initialOff)<1e-12,"Stationary observation does not incur movement regression cost");
        ConceptGoalPolicy.State rising=null;
        for(double value:new double[]{.02,.08,.15,.3,.5}){
            rising=ConceptGoalPolicy.observe(rising,value,value,1,true,true,true,500);
            check(rising.reached(.6,.45)==(value>=.45),"Scalar sequence finishes only when fresh activation crosses threshold");
        }
        var corner=new GridWorld();corner.wall(3,2,true);corner.add(new Blob(4.5,4.5,.3,1));
        check(corner.observe(new Pose(2,2,0)).rays().get(14).value()==0,"Corner-touching opaque wall blocks a diagonal ray");
        for(long seed=0;seed<20;seed++)for(var id:List.of("open","behind","detour","two","narrow")){
            var sample=run(id,seed,100);
            check(sample.state().equals("succeeded"),id+" must reach a fresh observed goal for seed "+seed);
        }
        System.out.println("PASS "+passed+" scenario/invariant assertions");
        ExplorationSmokeTest.run();
    }
    private GridSmokeTest() {}
}
