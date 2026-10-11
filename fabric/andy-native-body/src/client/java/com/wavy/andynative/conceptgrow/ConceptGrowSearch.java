package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptNodeGenerator;
import com.wavy.andynative.conceptpath.ConceptPlan;
import com.wavy.andynative.conceptpath.ConceptProbe;
import com.wavy.andynative.conceptpath.ConceptWorld;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Stateful stochastic skill search. Progress is real; no voxel A*, controls or five-edge ceiling. */
public final class ConceptGrowSearch {
    public static final int MAX_ATTEMPTS = 2400, MAX_TICKS = 600, MAX_FRONTIER = 96, MAX_RESERVE = 192;
    public static final int HORIZONTAL_RADIUS = 128, VERTICAL_RADIUS = 64;
    private record Key(BlockPos position, GrowEdge.Skill skill, BlockPos bearing, boolean tunneling, Set<BlockPos> edits) {}
    private record Pair(BlockPos from, BlockPos to, Set<BlockPos> edits) {}
    private static final class Branch {
        final long id; final Branch parent; final ConceptNodeGenerator.Node node;
        final GrowEdge edge; final RouteConcepts.Score score; final Set<BlockPos> removed;
        final double cost, dislike, distance;
        final List<String> startTriggers; final List<ConceptTrace.Update> updates;
        List<BlockPos> proposals; int cursor;
        Branch(long id, Branch parent, ConceptNodeGenerator.Node node, GrowEdge edge,
            RouteConcepts.Score score, Set<BlockPos> removed) {
            this(id,parent,node,edge,score,removed,List.of(),List.of());
        }
        Branch(long id,Branch parent,ConceptNodeGenerator.Node node,GrowEdge edge,RouteConcepts.Score score,
            Set<BlockPos> removed,List<String> startTriggers,List<ConceptTrace.Update> updates) {
            this.startTriggers=List.copyOf(startTriggers); this.updates=List.copyOf(updates);
            this.id=id; this.parent=parent; this.node=node; this.edge=edge; this.score=score;
            this.removed=Set.copyOf(removed); cost=parent==null ? 0 : parent.cost+score.total();
            dislike=parent==null ? 0 : parent.dislike+score.dislike();
            distance=parent==null ? 0 : parent.distance+Math.sqrt(edge.from().getSquaredDistance(edge.to()));
        }
        BlockPos p() { return node.position(); }
    }
    private record Ghost(Branch branch, int expires, String reason) {}
    private final GrowWorld world;
    private final ConceptModel concepts;
    private final BlockPos start, goal;
    private final long seed;
    private final Random random;
    private boolean firstFeasible;
    private final Branch root;
    private final List<Branch> frontier = new ArrayList<>(), reserve = new ArrayList<>();
    private final List<Ghost> ghosts = new ArrayList<>();
    private final Map<Key, Double> visited = new HashMap<>();
    private final Map<Pair, List<GrowEdge>> checkedEdges = new HashMap<>();
    private long nextId=1, revision;
    private int ticks, attempts, rejected, pruned, reactivated, cacheHits, lastImprovement, lastRelease;
    private double acceptance=1;
    private Branch winner;
    private String state="growing", reason="", lastReason="starting", validationReason="";
    private List<BlockPos> verification, verificationFeatures;
    private int verificationCursor, verificationFeatureCursor, verificationTicks;

    public ConceptGrowSearch(ConceptWorld source, BlockPos start, BlockPos goal, long seed) {
        this(source,start,goal,seed,ConceptModel.defaults());
    }
    /** Live approaches need a verified usable route without the preview's extra refinement wait. */
    static ConceptGrowSearch forApproach(ConceptWorld source, BlockPos start, BlockPos goal, long seed) {
        var search = new ConceptGrowSearch(source, start, goal, seed);
        search.firstFeasible = true;
        return search;
    }
    ConceptGrowSearch(ConceptWorld source,BlockPos start,BlockPos goal,long seed,ConceptModel concepts) {
        this.concepts=concepts;
        this.world=new GrowWorld(source); this.start=start.toImmutable(); this.goal=goal.toImmutable();
        this.seed=seed; random=new Random(seed);
        world.slice(Long.MAX_VALUE, Set.of());
        var sample=ConceptProbe.at(world,start);
        root=new Branch(nextId++,null,new ConceptNodeGenerator.Node(sample,0,"source"),null,null,Set.of());
        if (!within(goal) || !world.known(goal)) stop("unavailable","goal outside loaded V1 bounds (128 horizontal, 64 vertical)");
        else if (!world.known(start) || sample.confidence()<.6)
            stop("unavailable","source requires loaded concept evidence");
        else if (start.equals(goal)) { winner=root; beginVerification(); }
        else frontier.add(root);
    }
    public boolean running() { return state.equals("growing") || state.equals("refining") || state.equals("verifying"); }
    public String state() { return state; }
    public BlockPos start() { return start; }
    double routeCost() { return winner == null ? Double.POSITIVE_INFINITY : winner.cost; }
    /** Read-only handoff to the opt-in executor; preview search behavior is unchanged. */
    List<GrowEdge> executionRoute() {
        if (!state.equals("preview") || winner == null) throw new IllegalStateException("no finalized concept route");
        return path(winner).stream().filter(b -> b.edge != null).map(b -> b.edge).toList();
    }
    public void cancel(String why) { stop("cancelled",why); }
    private void stop(String status,String why) { state=status; reason=why; revision++; }

    /** Caller provides a fresh small tick deadline. Deterministic tests use Long.MAX_VALUE. */
    public void advance(long deadline) {
        if (!running()) return;
        ticks++; revision++;
        ghosts.removeIf(g -> g.expires()<ticks);
        if (state.equals("verifying")) { verify(deadline); return; }
        if (ticks>=MAX_TICKS || attempts>=MAX_ATTEMPTS || world.observations()>=240_000) {
            if (winner!=null) beginVerification(); else stop("search_limit","planning budget reached; not proof of no route");
            return;
        }
        // Costly branches remain available even if cheap proposals keep reproducing a dead end.
        if (!reserve.isEmpty() && (frontier.isEmpty() || ticks-lastRelease>=16)) releaseReserve();
        for (int n=0;n<3 && System.nanoTime()<=deadline;n++) {
            if (frontier.isEmpty()) { if (reserve.isEmpty()) break; releaseReserve(); }
            Branch parent=selectParent();
            world.slice(deadline,parent.removed);
            try {
                if (parent.proposals==null) parent.proposals=proposals(parent);
                if (parent.cursor>=parent.proposals.size()) { frontier.remove(parent); continue; }
                BlockPos destination=parent.proposals.get(parent.cursor++);
                if (ancestryContains(parent,destination)) continue;
                attempts++;
                Pair pair=new Pair(parent.p(),destination,parent.removed);
                List<GrowEdge> edges=checkedEdges.get(pair);
                if (edges==null) {
                    var node=new ConceptNodeGenerator.Node(ConceptProbe.at(world,destination),0,"skill endpoint");
                    edges=node.sample().confidence()<.6 ? List.of() : GrowEdgeGenerator.connect(world,parent.node,node);
                    checkedEdges.put(pair,edges);
                } else cacheHits++;
                if (edges.isEmpty()) { rejected++; lastReason="travel evidence or excavation applicability unavailable"; continue; }
                for (var edge:edges) accept(parent,edge);
            } catch (GrowWorld.SliceEnd end) {
                lastReason="tick slice exhausted; continue using cached observations";
                // Never classify an interrupted corridor as unreachable or silently lose its direct route.
                if (parent.proposals!=null && parent.cursor>0) parent.cursor--;
                break;
            }
        }
        trim();
        if (winner!=null && (firstFeasible || ticks-lastImprovement>=40)) beginVerification();
        else if (frontier.isEmpty() && reserve.isEmpty()) {
            if (winner!=null) beginVerification(); else stop("unavailable","sampled skill coverage exhausted; not proof of no route");
        }
    }
    private Branch selectParent() {
        frontier.sort(Comparator.comparingDouble(this::priority));
        // Mostly exploit, occasionally explore a different surviving prefix.
        return frontier.get(random.nextDouble()<.8 ? 0 : random.nextInt(Math.min(12,frontier.size())));
    }
    private double priority(Branch b) { return b.cost+.15*Math.sqrt(b.p().getSquaredDistance(goal)); }
    private void accept(Branch parent,GrowEdge edge) {
        if (edge.requiredSupports().stream().anyMatch(parent.removed::contains)) { rejected++; return; }
        var phases=ConceptTrace.plan(edge,parent.edge,parent.score,goal,world,parent.removed,concepts);
        Branch child=parent;
        for(var phase:phases) {
            var segment=phase.edge(); var score=phase.score();
            if(!Double.isFinite(score.total()) || ancestryContains(child,segment.to())) { rejected++; return; }
            Set<BlockPos> edits=new HashSet<>(child.removed); edits.addAll(segment.breaks());
            var sample=segment.evidence().getLast();
            var node=new ConceptNodeGenerator.Node(sample,0,"concept/skill extent");
            child=new Branch(nextId++,child,node,segment,score,edits,phase.startTriggers(),phase.updates());
        }
        var score=child.score;
        BlockPos bearing=normalized(child.edge.to().subtract(child.edge.from()));
        Key key=new Key(child.p(),child.edge.skill(),bearing,score.concepts().get("TUNNELING").activation()>0,child.removed);
        if (visited.getOrDefault(key,Double.POSITIVE_INFINITY)<=child.cost+1e-8) { rejected++; lastReason="dominated duplicate"; return; }
        visited.put(key,child.cost);
        if (child.p().equals(goal)) {
            if (winner==null || child.cost<winner.cost) { winner=child; lastImprovement=ticks; state="refining"; lastReason="validated candidate reached target; refining"; }
            return;
        }
        double allowance=8+acceptance*.75*(child.distance+Math.sqrt(child.p().getSquaredDistance(goal)));
        if (child.dislike>allowance) {
            String dominant=score.dominant();
            pruned++; reserve.add(child); ghosts.add(new Ghost(child,ticks+12,"disliked "+dominant));
            lastReason="pruned "+dominant+" suffix; parent/reserve retained";
        } else frontier.add(child);
    }
    private void releaseReserve() {
        reserve.sort(Comparator.comparingDouble(this::priority));
        acceptance=Math.min(64,acceptance*1.5); lastRelease=ticks;
        for (int i=0;i<3 && !reserve.isEmpty();i++) { frontier.add(reserve.removeFirst()); reactivated++; }
        lastReason="reconsider expensive alternatives; preference weights unchanged";
    }
    private void trim() {
        frontier.sort(Comparator.comparingDouble(this::priority));
        while (frontier.size()>MAX_FRONTIER) {
            Branch b=frontier.removeLast(); reserve.add(b); ghosts.add(new Ghost(b,ticks+12,"active candidate budget")); pruned++;
        }
        reserve.sort(Comparator.comparingDouble(this::priority));
        while (reserve.size()>MAX_RESERVE) reserve.removeLast();
        if (ghosts.size()>48) ghosts.subList(0,ghosts.size()-48).clear();
    }
    private List<BlockPos> proposals(Branch b) {
        BlockPos p=b.p(); LinkedHashSet<BlockPos> out=new LinkedHashSet<>();
        // Structural patterns warm-start proposals; coordinates are relative, geometry must still pass.
        out.add(goal); out.add(new BlockPos(goal.getX(),p.getY(),goal.getZ()));
        out.add(new BlockPos(p.getX(),goal.getY(),p.getZ()));
        out.add(new BlockPos(goal.getX(),p.getY(),p.getZ()));
        out.add(new BlockPos(p.getX(),p.getY(),goal.getZ()));
        BlockPos top=world.surface(p.getX(),p.getZ()), targetTop=world.surface(goal.getX(),goal.getZ());
        if (top!=null) out.add(top); if (targetTop!=null) out.add(targetTop);
        double bearing=Math.atan2(goal.getZ()-p.getZ(),goal.getX()-p.getX());
        // These are coverage seeds, never a restriction on headings. Goal bearing and random bearings remain continuous.
        for (int i=0;i<8;i++) out.add(p.add((int)Math.round(4*Math.cos(i*Math.PI/4)),0,(int)Math.round(4*Math.sin(i*Math.PI/4))));
        for (int length:new int[]{2,4}) {
            out.add(p.add((int)Math.round(-length*Math.cos(bearing)),0,(int)Math.round(-length*Math.sin(bearing))));
            out.add(p.add((int)Math.round(length*Math.cos(bearing+Math.PI/2)),0,(int)Math.round(length*Math.sin(bearing+Math.PI/2))));
            out.add(p.add((int)Math.round(length*Math.cos(bearing-Math.PI/2)),0,(int)Math.round(length*Math.sin(bearing-Math.PI/2))));
        }
        for (int i=0;i<14;i++) {
            double angle=i<8 ? bearing+(random.nextDouble()-.5)*Math.PI : random.nextDouble()*Math.PI*2;
            int length=new int[]{2,4,8,16,24}[random.nextInt(5)];
            int dx=(int)Math.round(Math.cos(angle)*length), dz=(int)Math.round(Math.sin(angle)*length);
            BlockPos flat=p.add(dx,0,dz); out.add(flat);
            BlockPos surface=world.surface(flat.getX(),flat.getZ()); if (surface!=null) out.add(surface);
            if (i<4) { int rise=Math.max(Math.abs(dx),Math.abs(dz)); out.add(p.add(dx,rise,dz)); out.add(p.add(dx,-rise,dz)); }
        }
        for (int distance:new int[]{2,4,8,16}) out.add(p.down(distance));
        return out.stream().filter(q -> !q.equals(p) && within(q)).toList();
    }
    private boolean within(BlockPos p) {
        return Math.abs((long)p.getX()-start.getX())<=HORIZONTAL_RADIUS
            && Math.abs((long)p.getZ()-start.getZ())<=HORIZONTAL_RADIUS
            && Math.abs((long)p.getY()-start.getY())<=VERTICAL_RADIUS;
    }
    private static BlockPos normalized(BlockPos p) {
        int gcd=gcd(gcd(Math.abs(p.getX()),Math.abs(p.getY())),Math.abs(p.getZ()));
        return gcd==0 ? BlockPos.ORIGIN : new BlockPos(p.getX()/gcd,p.getY()/gcd,p.getZ()/gcd);
    }
    private static int gcd(int a,int b) { while(b!=0) { int t=a%b;a=b;b=t; } return a; }
    private static boolean ancestryContains(Branch b,BlockPos p) { for(;b!=null;b=b.parent) if(b.p().equals(p)) return true; return false; }
    private void beginVerification() {
        state="verifying"; verification=world.observedCells(); verificationFeatures=world.observedFeatures();
        verificationCursor=0; verificationFeatureCursor=0; verificationTicks=0;
        validationReason="verify observed terrain before freezing result";
    }
    private void verify(long deadline) {
        verificationTicks++;
        int count=0;
        while(verificationCursor<verification.size() && count++<96 && System.nanoTime()<=deadline) {
            if (!world.unchanged(verification.get(verificationCursor++))) {
                winner=null; stop("terrain_changed","observed terrain/loading changed; start a fresh preview"); return;
            }
        }
        if (verificationCursor>=verification.size()) {
            count=0;
            while(verificationFeatureCursor<verificationFeatures.size() && count++<8 && System.nanoTime()<=deadline) {
                if(!world.featuresUnchanged(verificationFeatures.get(verificationFeatureCursor++))) {
                    winner=null; stop("terrain_changed","concept evidence changed; start a fresh preview"); return;
                }
            }
        }
        if (verificationCursor>=verification.size() && verificationFeatureCursor>=verificationFeatures.size())
            stop("preview","goal route found; perception unchanged; travel is a hypothesis, motors not executed");
        else if (verificationTicks>300) { winner=null; stop("search_limit","final validation budget reached"); }
    }

    public JsonObject snapshot(String requestId,String dimension) {
        JsonObject result=new JsonObject(); result.addProperty("schema","andy_concept_grow_v1");
        result.addProperty("request_id",requestId); result.addProperty("session_id",requestId); result.addProperty("revision",revision);
        result.addProperty("seed",seed); result.addProperty("state",state); result.addProperty("reason",reason);
        result.addProperty("last_decision",state.equals("verifying") ? validationReason : lastReason);
        result.addProperty("executed",false); result.addProperty("voxel_search_used",false); result.addProperty("coordinate_contract","feet_block");
        result.addProperty("concept_source","loaded_world_with_predicted_edits");
        result.addProperty("cost_policy","physical_work_plus_largest_active_concept_cost");
        result.addProperty("travel_policy","directional_waypoint_no_safety_validation");
        result.addProperty("node_policy","motor_intent_change_or_significant_update_of_any_concept");
        result.addProperty("concept_update_threshold",NodeBoundaryRule.SIGNIFICANT);
        result.addProperty("concept_activate_threshold",NodeBoundaryRule.ACTIVATE);
        result.addProperty("concept_deactivate_threshold",NodeBoundaryRule.DEACTIVATE); result.addProperty("optimality_proven",false);
        result.addProperty("ticks",ticks); result.addProperty("attempts",attempts); result.addProperty("rejected",rejected);
        result.addProperty("pruned",pruned); result.addProperty("reactivated",reactivated); result.addProperty("cache_hits",cacheHits);
        result.addProperty("observations",world.observations()); result.addProperty("active",frontier.size()); result.addProperty("reserve",reserve.size());
        result.addProperty("acceptance",acceptance); result.addProperty("best_cost",winner==null ? -1 : winner.cost);
        result.addProperty("found",winner!=null); result.addProperty("dimension",dimension);
        var best=winner!=null ? winner : frontier.stream().min(Comparator.comparingDouble(this::priority)).orElse(root);
        result.addProperty("display_cost",best.cost);
        JsonArray candidates=new JsonArray();
        frontier.stream().sorted(Comparator.comparingDouble(this::priority)).limit(12).forEach(b -> candidates.add(candidate(b,"active","")));
        reserve.stream().sorted(Comparator.comparingDouble(this::priority)).limit(8).forEach(b -> candidates.add(candidate(b,"reserve","")));
        for(var ghost:ghosts) candidates.add(candidate(ghost.branch(),"pruned",ghost.reason()));
        result.add("candidate_states",candidates);
        JsonArray route=new JsonArray(), steps=new JsonArray();
        var path=path(best);
        var decisions=boundaries(path);
        var checkpoints=compact(path,decisions);
        for(int i=0;i<checkpoints.size();i++) {
            var b=checkpoints.get(i); JsonObject n=ConceptPlan.coord(b.p()); n.addProperty("id",b.id);
            String why=b==root ? "source" : b.p().equals(goal) ? "goal" : b.node.reason();
            var triggers=decisions.getOrDefault(b.id,List.of());
            if(!triggers.isEmpty()) why=String.join("; ",triggers);
            JsonArray triggerJson=new JsonArray(); triggers.forEach(triggerJson::add); n.add("node_triggers",triggerJson);
            int at=path.indexOf(b);
            if(b.edge!=null) n.addProperty("incoming_motor",b.edge.skill().name());
            if(at+1<path.size()) {
                n.addProperty("outgoing_motor",path.get(at+1).edge.skill().name());
                n.add("concepts",path.get(at+1).score.json().getAsJsonObject("concepts"));
            }
            n.addProperty("reason",why); route.add(n);
        }
        for(var b:path) if(b.edge!=null) { JsonObject e=b.score.json(); e.addProperty("skill",b.edge.skill().name());
            e.addProperty("command",b.edge.command()); e.addProperty("adapter","preview_only");
            if(b.edge.travel()) e.add("motor_intent",TravelIntent.json(b.edge));
            e.addProperty("perceived_rise",b.edge.rise()); e.addProperty("perceived_descent",b.edge.descent());
            JsonArray ordered=new JsonArray(); b.updates.forEach(update -> ordered.add(update.json()));
            e.add("concept_updates",ordered);
            e.add("from",ConceptPlan.coord(b.edge.from())); e.add("to",ConceptPlan.coord(b.edge.to())); steps.add(e); }
        result.add("nodes",route); result.add("steps",steps); result.add("graph",graph(dimension,best));
        JsonArray chat=new JsonArray(); chat.add("[Conceptgrow] "+state+": animated preview; Andy is not moved. Seed "+seed+".");
        result.add("chat_lines",chat); return result;
    }
    private JsonObject candidate(Branch b,String state,String why) {
        JsonObject c=ConceptPlan.coord(b.p()); c.addProperty("id",b.id); c.addProperty("parent",b.parent==null ? 0 : b.parent.id);
        c.addProperty("state",state); c.addProperty("reason",why); c.addProperty("prefix_cost",b.cost);
        c.addProperty("dislike",b.dislike); c.addProperty("remaining_estimate",.15*Math.sqrt(b.p().getSquaredDistance(goal)));
        if(b.score!=null) { c.add("assessment",b.score.json()); c.addProperty("skill",b.edge.skill().name()); }
        return c;
    }
    private static List<Branch> path(Branch b) { List<Branch> out=new ArrayList<>(); for(;b!=null;b=b.parent) out.addFirst(b); return out; }
    private static Map<Long,List<String>> boundaries(List<Branch> path) {
        Map<Long,List<String>> reasons=new LinkedHashMap<>();
        var rule=new NodeBoundaryRule();
        for(int i=0;i+1<path.size();i++) {
            var b=path.get(i); var outgoing=path.get(i+1);
            var found=new LinkedHashSet<>(rule.observe(NodeBoundaryRule.motor(outgoing.edge),outgoing.score.concepts()));
            found.addAll(outgoing.startTriggers);
            if(i>0 && !found.isEmpty()) reasons.put(b.id,List.copyOf(found));
        }
        return reasons;
    }
    private static List<Branch> compact(List<Branch> path) { return compact(path,boundaries(path)); }
    private static List<Branch> compact(List<Branch> path,Map<Long,List<String>> reasons) {
        List<Branch> result=new ArrayList<>();
        for(int i=0;i<path.size();i++) if(i==0 || i==path.size()-1 || reasons.containsKey(path.get(i).id)) result.add(path.get(i));
        return result;
    }
    private JsonObject graph(String dimension,Branch best) {
        JsonObject graph=new JsonObject(); graph.addProperty("schema","nodes_and_edges_graph_v1");
        graph.addProperty("channel","conceptgrow"); graph.addProperty("dimension",dimension);
        if(state.equals("terrain_changed") || !within(goal) || state.equals("cancelled")
            && (reason.startsWith("world") || reason.startsWith("BODY left"))) {
            graph.addProperty("clear",true); return graph;
        }
        LinkedHashMap<Long,Branch> display=new LinkedHashMap<>(); Map<Long,Integer> colors=new HashMap<>();
        if(running()) {
            for(var ghost:ghosts) addPath(display,colors,ghost.branch(),0xAAFF675C);
            frontier.stream().sorted(Comparator.comparingDouble(this::priority)).limit(24)
                .forEach(b -> addPath(display,colors,b,0x707C94B5));
        }
        addPath(display,colors,best,0xFF7CFF9B);
        JsonArray nodes=new JsonArray(), edges=new JsonArray(); Map<Long,Integer> indices=new HashMap<>();
        for(var entry:display.entrySet()) {
            var b=entry.getValue(); indices.put(entry.getKey(),nodes.size()); JsonObject n=ConceptPlan.coord(b.p());
            n.addProperty("id",b.id); n.addProperty("color",b==root ? 0xFF55E6FF : b.p().equals(goal) ? 0xFFFFD740 : colors.get(b.id)); nodes.add(n);
        }
        if(display.values().stream().noneMatch(b -> b.p().equals(goal))) {
            JsonObject n=ConceptPlan.coord(goal); n.addProperty("id",0); n.addProperty("color",0xFFFFD740); nodes.add(n);
        }
        for(var b:display.values()) if(b.parent!=null) {
            // Compact each displayed branch path while sharing IDs; skip internal straight-run samples.
            var p=compact(path(b)); int at=p.indexOf(b); if(at<=0) continue;
            Branch before=p.get(at-1); if(!indices.containsKey(before.id)) continue;
            JsonObject e=new JsonObject(); e.addProperty("from",indices.get(before.id)); e.addProperty("to",indices.get(b.id));
            e.addProperty("color",colors.get(b.id)); e.addProperty("label",b.edge.skill().name()); edges.add(e);
        }
        graph.add("nodes",nodes); graph.add("edges",edges); return graph;
    }
    private static void addPath(Map<Long,Branch> display,Map<Long,Integer> colors,Branch end,int color) {
        for(var b:compact(path(end))) { display.putIfAbsent(b.id,b); colors.put(b.id,color); }
    }
}
