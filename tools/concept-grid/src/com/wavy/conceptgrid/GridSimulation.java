package com.wavy.conceptgrid;

import com.wavy.andynative.conceptcore.ConceptGoalPolicy;
import java.util.*;
import com.wavy.conceptgrid.GridWorld.*;

/** Discrete terrain/action adapter around the native getto goal policy. No Minecraft dependencies. */
public final class GridSimulation implements GridRun {
    public static final double THRESHOLD=.45, MINIMUM_COVERAGE=.6;
    public static final int MAX_EXPANSIONS=3600;
    private record Branch(long id,Pose pose,Branch parent,Observation view,ConceptGoalPolicy.State attention,
                          double tree,long ms,double cost) {}
    public record Frame(String phase,Pose agent,Pose probe,Observation vision,double tree,
                        ConceptGoalPolicy.State attention,int expanded,long ms,long branch,long parent,String reason) {}
    private final GridWorld world;
    private final Pose start;
    private final Random random;
    private final List<Branch> frontier=new ArrayList<>();
    private final Map<Pose,Double> cheapest=new HashMap<>();
    private final List<Frame> frames=new ArrayList<>();
    private final List<Pose> route=new ArrayList<>();
    private final boolean vanish;
    private Pose agent;
    private Branch actual;
    private int expanded,executionIndex;
    private long nextId;
    private String state="searching",reason="exploring concept-conditioned branches";

    public GridSimulation(GridWorld source,Pose start,long seed,boolean vanish) {
        world=source.copy();this.start=start;agent=start;random=new Random(seed);this.vanish=vanish;
        if(!world.traversable(start))throw new IllegalArgumentException("Agent starts in a wall or outside the board");
        var root=observe(start,null,0,0);frontier.add(root);cheapest.put(start,0.0);actual=root;
        record("observing",root,"initial real observation");
    }
    private Branch observe(Pose pose,Branch old,long elapsed,double cost) {
        var view=world.observe(pose);
        boolean comparable=old!=null && view.evidence()!=null && view.evidence().overlaps(old.view().evidence());
        boolean moved=old!=null && (pose.x()!=old.pose().x() || pose.y()!=old.pose().y());
        var attention=ConceptGoalPolicy.observe(old==null?null:old.attention(),view.activation(),view.activation(),
            view.coverage(),view.current(),comparable,moved,elapsed);
        double tree=ConceptGoalPolicy.latch(view.activation(),old==null?0:old.tree(),Math.exp(-elapsed/1500.0));
        return new Branch(++nextId,pose,old,view,attention,tree,(old==null?0:old.ms())+elapsed,cost);
    }
    public void advance(int operations) {
        if(operations<0)throw new IllegalArgumentException("Negative operation budget");
        for(int i=0;i<operations && running();i++) {
            if(state.equals("searching"))searchStep();else executeStep();
        }
    }
    private void searchStep() {
        if(frontier.isEmpty()){finish("exhausted","reachable grid hypotheses exhausted without current CLOSE",actual);return;}
        if(expanded>=MAX_EXPANSIONS){finish("budget_exhausted","search expansion budget reached",actual);return;}
        var branch=ConceptGoalPolicy.selectParent(frontier,b->b.cost()+b.attention().priorityPenalty(),
            b->b.view().current(),true,random);
        frontier.remove(branch);expanded++;
        record("searching",branch,"hypothetical view; agent has not moved");
        if(branch.attention().reached(MINIMUM_COVERAGE,THRESHOLD)) {
            for(var b=branch;b!=null;b=b.parent())route.add(b.pose());
            Collections.reverse(route);executionIndex=1;state="executing";
            if(vanish){world.clearBlobs();actual=observe(agent,actual,0,0);record("world_changed",actual,"blob removed after planning; arrival must be observed again");}
            return;
        }
        for(var pose:List.of(branch.pose().turn(-1),branch.pose().turn(1),branch.pose().forward())) {
            if(!world.traversable(pose))continue;
            boolean moved=pose.x()!=branch.pose().x() || pose.y()!=branch.pose().y();
            double cost=branch.cost()+(moved?.15:.1);
            if(cost+1e-9>=cheapest.getOrDefault(pose,Double.POSITIVE_INFINITY))continue;
            cheapest.put(pose,cost);
            frontier.add(observe(pose,branch,moved?500:250,cost));
        }
    }
    private void executeStep() {
        if(executionIndex<route.size()) {
            var next=route.get(executionIndex++);
            if(!world.traversable(next)){finish("failed","planned movement is now blocked",actual);return;}
            boolean moved=next.x()!=agent.x() || next.y()!=agent.y();agent=next;
            actual=observe(agent,actual,moved?500:250,0);
            record("executing",actual,moved?"move and observe":"turn and observe");
        }
        if(executionIndex>=route.size()) {
            // Independently resample at the actual agent, including zero-length routes.
            actual=observe(agent,actual,0,0);
            if(actual.attention().reached(MINIMUM_COVERAGE,THRESHOLD))finish("succeeded","fresh CLOSE(TREE) reached",actual);
            else finish("failed","current evidence does not confirm planned CLOSE(TREE)",actual);
        }
    }
    private void record(String phase,Branch b,String why) {
        frames.add(new Frame(phase,agent,b.pose(),b.view(),b.tree(),b.attention(),expanded,b.ms(),b.id(),b.parent()==null?0:b.parent().id(),why));
    }
    private void finish(String outcome,String why,Branch b){state=outcome;reason=why;record(outcome,b,why);}
    public void cancel(){if(running())finish("cancelled","cancelled by caller",actual);}
    public boolean running(){return state.equals("searching")||state.equals("executing");}
    public String state(){return state;}
    public String reason(){return reason;}
    public int expanded(){return expanded;}
    public Pose agent(){return agent;}
    public GridWorld world(){return world.copy();}
    public List<Frame> frames(){return List.copyOf(frames);}
    public List<Pose> route(){return List.copyOf(route);}
    public void finish(){while(running())advance(100);}
}
