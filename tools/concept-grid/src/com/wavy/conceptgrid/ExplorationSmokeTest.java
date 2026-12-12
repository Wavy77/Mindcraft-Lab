package com.wavy.conceptgrid;

import com.wavy.andynative.conceptcore.ExplorationPolicy;
import com.wavy.andynative.conceptcore.ExplorationPolicy.*;
import com.wavy.conceptgrid.GridWorld.*;
import java.util.*;
import java.nio.file.*;
import static com.wavy.conceptgrid.Json.obj;

/** Regression cases for the actual scan/follow/random policy and a fixed placement matrix. */
public final class ExplorationSmokeTest {
    private static int assertions;
    private static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);assertions++;}
    public static void run() throws Exception {
        check(ExplorationPolicy.shouldScan(.65,.65,0,true,null),"OFF threshold must start scan");
        check(!ExplorationPolicy.shouldScan(.64,.64,0,true,null),"Low stable OFF preserves current action");
        var instruction=new Instruction("GOINGUP",.9);
        check(!ExplorationPolicy.shouldScan(1,1,8,false,instruction),"Immediate instructional signal inhibits scan");
        check(ExplorationPolicy.decide(1,instruction,List.of(),false,new Random(42)).mode()==Mode.INSTRUCTION,"Instruction precedes sensor scan and random walking");
        check(ExplorationPolicy.decide(1,null,List.of(),false,new Random(42)).mode()==Mode.SCAN,"Do not random-walk before turning vision");
        var choices=List.of(new Direction(0,.95,.02,true,0,0),new Direction(1,.4,.4,true,1,90),new Direction(2,.1,.7,false,0,180));
        var follow=ExplorationPolicy.decide(1,null,choices,true,new Random(42));
        check(follow.mode()==Mode.FOLLOW&&follow.direction().id()==1,"Only a safe concept-supported OFF decrease selects follow");
        var fake=ExplorationPolicy.decide(1,null,List.of(new Direction(0,.1,0,true,0,0)),true,new Random(42));
        check(fake.mode()==Mode.RANDOM,"An OFF change without concept activation cannot guide exploration");
        check(ExplorationPolicy.decide(1,null,List.of(),true,new Random(42)).mode()==Mode.BLOCKED,"No safe steps means blocked");
        var randomDirections=List.of(new Direction(0,1,0,true,4,0),new Direction(1,1,0,true,0,90),new Direction(2,1,0,true,0,180));
        var selected=new HashSet<Integer>();var random=new Random(42);
        for(int sample=0;sample<20;sample++){var d=ExplorationPolicy.decide(1,null,randomDirections,true,random);check(d.mode()==Mode.RANDOM&&d.direction().id()!=0,"Random exploration avoids more-visited safe neighbors");selected.add(d.direction().id());}
        check(selected.size()>1,"Random choice must not always select a fixed bearing");
        var reports=new ArrayList<Object>();
        for(var id:Scenarios.IDS){
            var s=Scenarios.named(id);var sim=new GridExploration(s.world(),s.start(),42,s.vanish());sim.finish();
            String expected=Set.of("absent","occluded").contains(id)?"budget_exhausted":s.expected();
            check(sim.state().equals(expected),"Exploration "+id+": expected "+expected+", got "+sim.state());
            validateFrames(sim,s.world());
            reports.add(obj("fixture",id,"seed",42,"state",sim.state(),"operations",sim.expanded()));
            System.out.println("PASS exploration "+id+" -> "+sim.state()+" ("+sim.expanded()+" actions)");
        }
        var s=Scenarios.named("detour");var a=new GridExploration(s.world(),s.start(),42,false);var b=new GridExploration(s.world(),s.start(),42,false);
        while(a.running())a.advance(1);b.finish();
        check(a.frames().equals(b.frames()),"Budget slicing must not change actual exploration trace");
        var noTree=Scenarios.named("absent");var empty=new GridExploration(noTree.world(),noTree.start(),42,false);empty.advance(40);
        check(empty.frames().stream().anyMatch(f->f.phase().equals("random_walk")),"Empty world must actually walk, not only turn or inspect virtual branches");
        check(empty.frames().stream().noneMatch(f->f.phase().equals("follow_selected")),"Empty world must not manufacture a guiding signal");
        empty.cancel();var cancelled=empty.frames();empty.advance(10);check(cancelled.equals(empty.frames()),"Cancellation stops exploration");
        int successes=0,total=0;var failures=new ArrayList<Object>();
        double[][] layouts={{11.5,2.5,1.1,2,12},{2.5,12.5,.5,12,2},{7.5,7.5,2,1,1},{2.5,2.5,.7,12,12},
            {12.5,12.5,1.5,1,13},{7.5,2.5,.5,7,13}};
        for(var layout:layouts)for(int heading=0;heading<4;heading++)for(long seed=0;seed<5;seed++){
            var world=new GridWorld();world.add(new Blob(layout[0],layout[1],layout[2],1));
            var start=new Pose((int)layout[3],(int)layout[4],heading);var sim=new GridExploration(world,start,seed,false);sim.finish();
            total++;if(sim.state().equals("succeeded"))successes++;
            var row=obj("blob",List.of(layout[0],layout[1],layout[2]),"agent",List.of(start.x(),start.y(),start.heading()),"seed",seed,"state",sim.state(),"operations",sim.expanded());
            reports.add(row);if(!sim.state().equals("succeeded"))failures.add(row);
            validateFrames(sim,world);
        }
        Files.createDirectories(Path.of("build"));
        Files.writeString(Path.of("build","exploration-results.json"),Json.encode(obj("schema","exploration_validation_v1","matrix_total",total,"matrix_successes",successes,"failures",failures,"runs",reports)));
        System.out.println("PLACEMENT MATRIX "+successes+"/"+total+" succeeded; "+failures.size()+" bounded failures");
        check(successes==total,"Placement matrix must reach TREE within the fixed action budget; failures retained in build/exploration-results.json");
        System.out.println("PASS "+assertions+" exploration policy/trace assertions");
    }
    private static void validateFrames(GridExploration sim,GridWorld world){
        GridSimulation.Frame previous=null;
        for(var f:sim.frames()){
            check(f.agent().equals(f.probe()),"Exploration must observe only at the actual agent pose");
            check(world.traversable(f.agent()),"Walking cannot enter walls");
            if(previous!=null){
                int distance=Math.abs(f.agent().x()-previous.agent().x())+Math.abs(f.agent().y()-previous.agent().y());
                check(distance<=1,"Actions must not teleport the agent");
                if(f.phase().equals("scanning"))check(distance==0,"Vision scanning must not move the eye to a future cell");
            }
            if(f.phase().equals("succeeded"))check(f.attention().reached(.6,.45),"Goal success requires actual fresh CLOSE");
            previous=f;
        }
    }
    private ExplorationSmokeTest(){}
}
