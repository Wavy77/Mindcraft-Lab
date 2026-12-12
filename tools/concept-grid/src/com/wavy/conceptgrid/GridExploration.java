package com.wavy.conceptgrid;

import com.wavy.andynative.conceptcore.ConceptGoalPolicy;
import com.wavy.andynative.conceptcore.ExplorationPolicy;
import com.wavy.conceptgrid.GridWorld.*;
import java.util.*;

/** Actual-agent exploration: every camera rotation and every movement is followed by a real grid observation. */
public final class GridExploration implements GridRun {
    public static final int MAX_OPERATIONS=2400;
    private final GridWorld world;
    private final Random random;
    private final boolean vanish;
    private final List<GridSimulation.Frame> frames=new ArrayList<>();
    private final List<Pose> route=new ArrayList<>();
    private final Map<String,Integer> visits=new HashMap<>();
    private final List<ExplorationPolicy.Direction> directions=new ArrayList<>();
    private Pose agent;
    private Observation observation;
    private ConceptGoalPolicy.State attention;
    private double tree,previousOff,baselineOff;
    private long ms,id;
    private int operations,scanCount,scanStart,selected=-1,randomRemaining;
    private boolean scanning,vanished;
    private String state="running",reason="initial observation",moveMode="following";

    public GridExploration(GridWorld source,Pose start,long seed,boolean vanish) {
        world=source.copy();agent=start;random=new Random(seed);this.vanish=vanish;
        if(!world.traversable(agent))throw new IllegalArgumentException("Agent must start in an open cell");
        visits.put(key(agent),1);route.add(agent);observe(0);record("observing",reason);
    }
    private static String key(Pose p){return p.x()+","+p.y();}
    private void observe(long elapsed) {
        var before=observation;var old=attention;observation=world.observe(agent);
        boolean comparable=before!=null&&observation.evidence()!=null&&observation.evidence().overlaps(before.evidence());
        previousOff=old==null?1:old.off();
        boolean moved=!route.isEmpty()&&frames.size()>0&&(agent.x()!=frames.getLast().agent().x()||agent.y()!=frames.getLast().agent().y());
        attention=ConceptGoalPolicy.observe(old,observation.activation(),observation.activation(),observation.coverage(),
            observation.current(),comparable,moved,elapsed);
        tree=ConceptGoalPolicy.latch(observation.activation(),tree,Math.exp(-elapsed/1500.0));ms+=elapsed;
    }
    private void record(String phase,String detail) {
        frames.add(new GridSimulation.Frame(phase,agent,agent,observation,tree,attention,operations,ms,++id,id-1,detail));
    }
    private boolean completed(){return attention.reached(GridSimulation.MINIMUM_COVERAGE,GridSimulation.THRESHOLD);}
    public void advance(int budget) {
        if(budget<0)throw new IllegalArgumentException("Negative operation budget");
        for(int i=0;i<budget&&running();i++)step();
    }
    private void step() {
        if(completed()) {
            if(vanish&&!vanished){world.clearBlobs();vanished=true;observe(0);record("world_changed","blob disappears before confirmation");}
            observe(0);
            if(completed()){finish("succeeded","fresh CLOSE(TREE) reached");return;}
            if(vanished){finish("failed","fresh confirmation rejected disappeared TREE");return;}
        }
        if(operations++>=MAX_OPERATIONS){finish("budget_exhausted","bounded exploration budget reached; no claim of target absence");return;}
        if(scanning){scanStep();return;}
        if(selected>=0) {
            if(agent.heading()!=selected){agent=new Pose(agent.x(),agent.y(),selected);observe(250);record("orienting","face the selected "+moveMode+" direction");return;}
            if(!world.traversable(agent.forward())){selected=-1;randomRemaining=0;beginScan();return;}
            agent=agent.forward();route.add(agent);visits.merge(key(agent),1,Integer::sum);observe(500);
            record(moveMode,moveMode.equals("random_walk")?"no useful OFF reduction; exploratory walking":"walk toward concept evidence that reduced OFF");
            if(moveMode.equals("random_walk")) {
                if(--randomRemaining<=0)selected=-1;
            } else selected=-1;
            return;
        }
        boolean safe=world.traversable(agent.forward());
        if(ExplorationPolicy.shouldScan(attention.off(),previousOff,attention.stalledSeconds(),safe,null)
                || observation.activation()<ExplorationPolicy.MIN_ACTIVATION)beginScan();
        else {selected=agent.heading();moveMode="following";}
    }
    private void beginScan(){
        scanning=true;scanCount=0;scanStart=agent.heading();baselineOff=attention.off();directions.clear();
        record("scan_started","OFF="+baselineOff+"; no active instruction; turn vision at the actual agent cell");
    }
    private void scanStep() {
        // Include the starting heading, then physically turn through the other three. Never move the eye to another cell.
        agent=new Pose(agent.x(),agent.y(),scanStart+scanCount);observe(scanCount==0?0:250);route.add(agent);
        var next=agent.forward();
        directions.add(new ExplorationPolicy.Direction(agent.heading(),attention.off(),observation.activation(),world.traversable(next),
            visits.getOrDefault(key(next),0),Math.min(Math.floorMod(agent.heading()-scanStart,4),Math.floorMod(scanStart-agent.heading(),4))*90));
        record("scanning","same-cell vision turn "+(scanCount+1)+"/4; OFF="+attention.off());
        if(++scanCount<4)return;
        scanning=false;
        var decision=ExplorationPolicy.decide(baselineOff,null,directions,true,random);
        if(decision.mode()==ExplorationPolicy.Mode.BLOCKED){finish("blocked",decision.reason());return;}
        selected=decision.direction().id();moveMode=decision.mode()==ExplorationPolicy.Mode.FOLLOW?"following":"random_walk";
        randomRemaining=decision.mode()==ExplorationPolicy.Mode.RANDOM?1+random.nextInt(3):0;
        record(decision.mode()==ExplorationPolicy.Mode.FOLLOW?"follow_selected":"random_selected",
            decision.reason()+"; baseline OFF="+baselineOff+", selected OFF="+decision.direction().off()+", heading="+selected);
    }
    private void finish(String outcome,String detail){state=outcome;reason=detail;record(outcome,detail);}
    public void cancel(){if(running())finish("cancelled","cancelled by caller");}
    public boolean running(){return state.equals("running");}
    public String state(){return state;}
    public String reason(){return reason;}
    public int expanded(){return operations;}
    public Pose agent(){return agent;}
    public List<GridSimulation.Frame> frames(){return List.copyOf(frames);}
    public List<Pose> route(){return List.copyOf(route);}
}
