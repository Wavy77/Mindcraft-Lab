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
    public static final int MAX_ATTEMPTS = 2400, MAX_TICKS = 600;
    public static final int HORIZONTAL_RADIUS = 128, VERTICAL_RADIUS = 64;
    private static final double MIN_EXPANSION_COST = .15;
    private static final double OBSERVATIONS_PER_WORK_UNIT = 1024;
    private record Key(BlockPos position, GrowEdge.Skill skill, BlockPos bearing, boolean tunneling, Set<BlockPos> edits,Set<BlockPos> placements,String perception) {}
    private record Pair(BlockPos from, BlockPos to, Set<BlockPos> edits,Set<BlockPos> placements) {}
    private static final class Branch {
        final long id; final Branch parent; final ConceptNodeGenerator.Node node;
        final GrowEdge edge; final RouteConcepts.Score score; final Set<BlockPos> removed,placed;
        final double cost, dislike;
        final List<String> startTriggers; final List<ConceptTrace.Update> updates;
        final DiffuserPerception.State perception;
        List<BlockPos> proposals; int cursor; EdgeWork acceptance;
        double expansionCost, nextExpansion;
        Branch(long id, Branch parent, ConceptNodeGenerator.Node node, GrowEdge edge,
            RouteConcepts.Score score, Set<BlockPos> removed) {
            this(id,parent,node,edge,score,removed,List.of(),List.of(),null);
        }
        Branch(long id,Branch parent,ConceptNodeGenerator.Node node,GrowEdge edge,RouteConcepts.Score score,
            Set<BlockPos> removed,List<String> startTriggers,List<ConceptTrace.Update> updates,DiffuserPerception.State perception) {
            this.perception=perception;
            this.startTriggers=List.copyOf(startTriggers); this.updates=List.copyOf(updates);
            this.id=id; this.parent=parent; this.node=node; this.edge=edge; this.score=score;
            this.removed=Set.copyOf(removed); cost=parent==null ? 0 : parent.cost+score.total();
            var additions=new HashSet<BlockPos>();
            if(parent!=null) additions.addAll(parent.placed);
            if(edge!=null) {
                additions.removeAll(edge.breaks());
                if(edge.skill()==GrowEdge.Skill.BRIDGE) additions.addAll(edge.requiredSupports());
            }
            placed=Set.copyOf(additions);
            dislike=parent==null ? 0 : parent.dislike+score.dislike();
        }
        BlockPos p() { return node.position(); }
    }
    private static final Comparator<Branch> EXPANSION_ORDER =
        Comparator.comparingDouble((Branch branch) -> branch.nextExpansion).thenComparingLong(branch -> branch.id);
    private final GrowWorld world;
    private final ConceptModel concepts;
    private final BlockPos start;
    private BlockPos goal; // Null until a goal-free diffuser selects a qualifying concept position.
    private final boolean conceptGoal;
    private final SpatialConcept goalConcept;
    private final boolean fieldGoal;
    private boolean inspectionEnabled;
    private JsonObject frozenExplorationGraph;
    static final int MAX_CONCEPT_CANDIDATES = 1;
    private final Map<BlockPos,Branch> conceptCandidates = new LinkedHashMap<>();
    private double selectedConceptActivation;
    private final Map<String,JsonObject> frozenObservations=new LinkedHashMap<>();
    private final Map<String,JsonObject> conceptConsiderations=new LinkedHashMap<>();
    private final JsonArray frozenDecisions=new JsonArray();
    private volatile String frozenArchive="",frozenArchiveState="",frozenArchiveError="";
    private final long seed;
    record TravelSegment(BlockPos from, BlockPos to) {}
    private Set<TravelSegment> blockedTravel = Set.of();
    void avoidTravel(Set<TravelSegment> segments) { blockedTravel=Set.copyOf(segments); }
    private final Branch root;
    // Every eligible tip shares one queue, bounded by the search's proposal budget.
    private final List<Branch> frontier = new ArrayList<>();
    private final Map<Key, Double> visited = new HashMap<>();
    private final Map<Pair, List<GrowEdge>> checkedEdges = new HashMap<>();
    private long nextId=1, revision;
    private int ticks, attempts, rejected, cacheHits, proposalResumes;
    private int expansionObservationStart=-1;
    private ProposalJob pendingProposal;
    private final Set<String> loggedObservers=new HashSet<>();
    private final Set<Long> loggedRawViews=new HashSet<>();
    private static final class ProposalJob {
        final Branch parent;final BlockPos destination;final int id;
        ConceptNodeGenerator.Node endpoint;List<GrowEdge> edges;int edgeCursor,resumes;
        ProposalJob(Branch parent,BlockPos destination,int id){this.parent=parent;this.destination=destination;this.id=id;}
        String stage(){return edges==null?(endpoint==null?"endpoint":"corridor"):parent.acceptance==null?"edge":parent.acceptance.stage;}
    }
    private Branch winner;
    private String state="growing", reason="", lastReason="starting", validationReason="";
    private List<BlockPos> verification, verificationFeatures;
    private List<GrowWorld.ViewKey> verificationViews;
    private int verificationViewCursor;
    private int verificationCursor, verificationFeatureCursor, verificationTicks;
    private com.wavy.andynative.record.ConceptSearchJournal replay;
    private java.util.function.Consumer<JsonObject> explorationObserver;
    /** Read-only observation stream. Scheduling and all search decisions remain unchanged. */
    void observeExploration(java.util.function.Consumer<JsonObject> observer) { explorationObserver=observer; }

    private JsonArray explorationPrefix(Branch end) {
        var nodes=new JsonArray();
        for(var branch:compact(path(end))) {
            var node=ConceptPlan.coord(branch.p()); node.addProperty("id",branch.id);
            node.addProperty("incoming_motor",branch.edge==null ? "" : branch.edge.skill().name()); nodes.add(node);
        }
        return nodes;
    }
    private void explore(Branch parent,List<ConceptTrace.Phase> phases) {
        if(explorationObserver==null) return;
        var prefix=explorationPrefix(parent);
        String previousMotor=parent.edge==null ? "" : parent.edge.skill().name();
        for(var phase:phases) for(int i=0;i<phase.updates().size();i++) {
            var update=phase.updates().get(i);
            var previousNode=prefix.get(prefix.size()-1).getAsJsonObject();
            boolean same=previousNode.get("x").getAsInt()==update.position().getX()
                && previousNode.get("y").getAsInt()==update.position().getY() && previousNode.get("z").getAsInt()==update.position().getZ();
            if(!update.changes().isEmpty() && !same) {
                var node=ConceptPlan.coord(update.position());
                node.addProperty("incoming_motor",previousMotor); prefix.add(node);
            }
            var to=i+1<phase.updates().size() ? phase.updates().get(i+1).position() : phase.edge().to();
            var sample=update.json(); sample.addProperty("event","concept_observed");
            sample.addProperty("observed_nanos",Long.toString(update.observedNanos()));
            sample.addProperty("parent",parent.id); sample.addProperty("motor",update.motor().name());
            sample.addProperty("command",phase.edge().command()); sample.add("from",ConceptPlan.coord(update.position()));
            sample.add("to",ConceptPlan.coord(to)); sample.add("prefix",prefix.deepCopy());
            var held=new JsonArray(); MotorAssociations.held(update.motor()).forEach(held::add); sample.add("held",held);
            sample.addProperty("motor_available",MotorAssociations.unavailable(phase.edge(),Set.of()).isEmpty());
            sample.addProperty("executed",false); sample.addProperty("node_boundary",!update.changes().isEmpty());
            explorationObserver.accept(sample);
            previousMotor=update.motor().name();
        }
    }

    public com.wavy.andynative.record.ConceptSearchJournal recordTo(java.nio.file.Path directory, String origin, String requestId) {
        if (replay != null && !replay.closed()) return replay;
        JsonObject context = new JsonObject(); context.addProperty("origin", origin); context.addProperty("request_id", requestId);
        context.addProperty("planner", "conceptgrow"); context.addProperty("seed", seed);
        context.add("start", ConceptPlan.coord(start));
        if(goal != null) context.add("goal", ConceptPlan.coord(goal));
        if(conceptGoal) { context.addProperty("goal_concept",goalConcept.id());context.addProperty("concept_threshold",goalConcept.threshold());
            context.addProperty(goalConcept.id().toLowerCase(java.util.Locale.ROOT)+"_threshold",goalConcept.threshold()); }
        replay = new com.wavy.andynative.record.ConceptSearchJournal(directory, context);
        loggedObservers.clear();loggedRawViews.clear();
        trace("route_assessed", root, "source");
        if(root.perception!=null) recordView(root,root.perception);
        if(state.equals("verifying"))freezeCoordinateExploration();
        if (winner != null) for (var branch : path(winner)) if (branch != root) trace("route_restored", branch, "finalized preview handoff");
        return replay;
    }
    public void replayEvent(String event, JsonObject data) {
        if(inspectionEnabled && frozenArchive.isEmpty() && event.equals("proposal_rejected")) {
            var decision=data.deepCopy();decision.addProperty("event",event);decision.addProperty("attempt",attempts);frozenDecisions.add(decision);
        }
        if (replay != null) replay.event(event, ticks, data);
    }
    public void closeReplay() { if (replay != null) replay.close(); }
    private void trace(String event, Branch branch, String why) {
        if(inspectionEnabled && frozenArchive.isEmpty()) {
            var decision=candidate(branch,event,why);decision.addProperty("event",event);decision.addProperty("attempt",attempts);
            if(branch.perception!=null) decision.addProperty("observer_signature",branch.perception.signature());
            if(branch.edge!=null) {decision.add("from",ConceptPlan.coord(branch.edge.from()));decision.add("to",ConceptPlan.coord(branch.edge.to()));}
            frozenDecisions.add(decision);
        }
        if(explorationObserver!=null && Set.of("route_retained","route_rejected","route_selected").contains(event)) {
            var frame=candidate(branch,event,why); frame.addProperty("event",event);
            frame.add("prefix",explorationPrefix(branch)); frame.add("to",ConceptPlan.coord(branch.p()));
            frame.addProperty("motor",branch.edge==null ? "NONE" : branch.edge.skill().name());
            frame.addProperty("command",branch.edge==null ? "" : branch.edge.command());
            var held=new JsonArray(); if(branch.edge!=null) MotorAssociations.held(branch.edge.skill()).forEach(held::add);
            frame.add("held",held); frame.addProperty("motor_available",true); frame.addProperty("executed",false);
            explorationObserver.accept(frame);
        }
        if (replay == null || replay.closed()) return;
        JsonObject data = candidate(branch, event, why);
        JsonArray triggers = new JsonArray(); branch.startTriggers.forEach(triggers::add); data.add("node_triggers", triggers);
        if (branch.edge != null) {
            data.add("from", ConceptPlan.coord(branch.edge.from())); data.add("to", ConceptPlan.coord(branch.edge.to()));
            data.addProperty("command", branch.edge.command());
            JsonArray updates = new JsonArray(); branch.updates.forEach(update -> updates.add(update.json()));
            data.add("concept_updates", updates);
        }
        replay.event(event, ticks, data);
    }

    public ConceptGrowSearch(ConceptWorld source, BlockPos start, BlockPos goal, long seed) {
        this(source,start,goal,seed,ConceptModel.defaults());
    }
    /** Approach queries use the same stop condition without retaining frozen views. */
    static ConceptGrowSearch forApproach(ConceptWorld source, BlockPos start, BlockPos goal, long seed) {
        var search = new ConceptGrowSearch(source, start, goal, seed);
        search.inspectionEnabled=false;
        return search;
    }
    public static ConceptGrowSearch walkToTree(ConceptWorld source, BlockPos start, long seed) {
        return walkToConcept(source,start,seed,"TREE");
    }
    public static ConceptGrowSearch walkToConcept(ConceptWorld source,BlockPos start,long seed,String name) {
        return new ConceptGrowSearch(source,start,null,seed,ConceptModel.defaults(),SpatialConcept.named(name));
    }
    ConceptGrowSearch(ConceptWorld source,BlockPos start,BlockPos goal,long seed,ConceptModel concepts) {
        this(source,start,goal,seed,concepts,null);
    }
    private ConceptGrowSearch(ConceptWorld source,BlockPos start,BlockPos goal,long seed,ConceptModel concepts,SpatialConcept goalConcept) {
        this.goalConcept=goalConcept;this.conceptGoal=goalConcept!=null;
        this.inspectionEnabled=conceptGoal || source.vision()!=null;
        this.fieldGoal=conceptGoal && source.vision()!=null;
        this.world=new GrowWorld(source); this.start=start.toImmutable(); this.goal=goal==null ? null : goal.toImmutable();
        if(conceptGoal && fieldGoal)concepts=concepts.withAttention();
        this.concepts=source.vision()!=null ? concepts.withVisualNames() : conceptGoal && !concepts.names().contains(goalConcept.id()) ? concepts.with(new ConceptModel.Definition(goalConcept.id(), c ->
            new RouteConcepts.Value(goalConcept.activation(world.features(c.edge().to())),0,
                "hypothetical "+goalConcept.id()+" evidence; destination predicate, not a motor association"),null)) : concepts;
        this.seed=seed;
        world.slice(Long.MAX_VALUE, Set.of());
        var sample=ConceptProbe.at(world,start);
        var initialPerception=world.initialPerception(start);
        if(initialPerception!=null && conceptGoal && fieldGoal)initialPerception=initialPerception.attend(goalConcept);
        root=new Branch(nextId++,null,new ConceptNodeGenerator.Node(sample,0,"source"),null,null,Set.of(),List.of(),List.of(),initialPerception);
        if (goal != null && (!within(goal) || !world.known(goal))) stop("unavailable","goal outside loaded V1 bounds (128 horizontal, 64 vertical)");
        else if (!world.known(start) || sample.confidence()<.6)
            stop("unavailable","source requires loaded concept evidence");
        else if (start.equals(goal)) { winner=root; beginVerification(); }
        else { enqueue(root,0); if(conceptGoal) considerConcept(root); }
    }
    public boolean running() { return state.equals("growing") || state.equals("verifying"); }
    public String state() { return state; }
    public BlockPos start() { return start; }
    BlockPos goal() { return goal; }
    long seed() { return seed; }
    com.wavy.andynative.perception.ViewPose destinationView() { return winner==null || winner.perception==null ? null : winner.perception.pose(); }
    SpatialConcept destinationConcept() { return goalConcept; }
    void prepareForExecution() {
        executionRoute();
        // Named diffusion already accepted this prefix. Handoff consumes it unchanged.
        if(!conceptGoal) beginVerification();
    }
    double routeCost() { return winner == null ? Double.POSITIVE_INFINITY : winner.cost; }
    /** Read-only handoff to the opt-in executor; preview search behavior is unchanged. */
    List<GrowEdge> executionRoute() {
        if (!state.equals("preview") || winner == null) throw new IllegalStateException("no finalized concept route");
        return path(winner).stream().filter(b -> b.edge != null).map(b -> b.edge).toList();
    }
    public void cancel(String why) { stop("cancelled",why); }
    private void stop(String status,String why) {
        state=status; reason=why; revision++;
        JsonObject detail = new JsonObject(); detail.addProperty("state", status); detail.addProperty("reason", why);
        if (winner != null) detail.addProperty("route_id", winner.id);
        if (winner != null && status.equals("preview")) trace("route_finalized", winner, why);
        replayEvent("search_finished", detail);
    }

    /** Caller provides a fresh small tick deadline. Deterministic tests use Long.MAX_VALUE. */
    public void advance(long deadline) {
        if (!running()) return;
        ticks++; revision++;
        if(conceptGoal && goal==null && !conceptCandidates.isEmpty()) { chooseConcept(); return; }
        if (state.equals("verifying")) { verify(deadline); return; }
        for (int n=0;n<3 && System.nanoTime()<=deadline;n++) {
            if (ticks>=MAX_TICKS || (attempts>=MAX_ATTEMPTS && pendingProposal==null) || world.observations()>=240_000) {
                stop("search_limit","planning budget reached; not proof of no route");
                return;
            }
            if (frontier.isEmpty()) break;
            Branch parent=pendingProposal==null ? java.util.Collections.min(frontier,EXPANSION_ORDER) : pendingProposal.parent;
            if (expansionObservationStart<0) expansionObservationStart=world.observations();
            world.slice(deadline,parent.removed,parent.placed);
            try {
                if(pendingProposal==null) {
                    if(parent.proposals==null)parent.proposals=proposals(parent);
                    while(parent.cursor<parent.proposals.size() && ancestryContains(parent,parent.proposals.get(parent.cursor)))
                        parent.cursor++;
                    if(parent.cursor>=parent.proposals.size()) {
                        frontier.remove(parent); expansionObservationStart=-1; continue;
                    }
                    BlockPos destination=parent.proposals.get(parent.cursor++);
                    attempts++;
                    pendingProposal=new ProposalJob(parent,destination,attempts);
                    var started=ConceptPlan.coord(destination);started.addProperty("proposal_id",attempts);started.addProperty("parent",parent.id);
                    started.addProperty("expansion_cost",parent.expansionCost);
                    started.addProperty("virtual_finish",parent.nextExpansion);
                    replayEvent("proposal_started",started);
                }
                var job=pendingProposal;BlockPos destination=job.destination;
                Pair pair=new Pair(parent.p(),destination,parent.removed,parent.placed);
                List<GrowEdge> edges=job.edges;
                if(edges==null) {
                    edges=checkedEdges.get(pair);
                    if(edges==null) {
                        if(job.endpoint==null)job.endpoint=new ConceptNodeGenerator.Node(ConceptProbe.at(world,destination),0,"skill endpoint");
                        edges=job.endpoint.sample().confidence()<.6?List.of():GrowEdgeGenerator.connect(world,parent.node,job.endpoint);
                        checkedEdges.put(pair,edges);
                    } else cacheHits++;
                    job.edges=edges;
                }
                if (edges.isEmpty()) { rejected++; lastReason="travel evidence or excavation applicability unavailable";
                    JsonObject detail = ConceptPlan.coord(destination); detail.addProperty("parent", parent.id);
                    detail.addProperty("reason", lastReason); replayEvent("proposal_rejected", detail);
                    if(explorationObserver!=null) {
                        var frame=detail.deepCopy(); frame.addProperty("event","proposal_rejected");
                        frame.addProperty("motor","NONE"); frame.add("prefix",explorationPrefix(parent));
                        frame.add("from",ConceptPlan.coord(parent.p())); frame.add("to",ConceptPlan.coord(destination));
                        frame.addProperty("executed",false); explorationObserver.accept(frame);
                    }
                    completeProposal("rejected");continue; }
                while(job.edgeCursor<edges.size()) {
                    var edge=edges.get(job.edgeCursor);
                    accept(parent,edge);job.edgeCursor++;
                    if(conceptGoal && !conceptCandidates.isEmpty()) { completeProposal("accepted");chooseConcept(); return; }
                    if(winner!=null) { completeProposal("accepted");beginVerification(); return; }
                }
                completeProposal("assessed");
            } catch (GrowWorld.SliceEnd end) {
                proposalResumes++;if(pendingProposal!=null)pendingProposal.resumes++;
                lastReason="tick slice exhausted; resume "+(pendingProposal==null?"proposal generation":pendingProposal.stage());
                break;
            }
        }
        if (frontier.isEmpty()) {
            stop("unavailable","sampled skill coverage exhausted; not proof of no route");
        }
    }
    private void completeProposal(String outcome) {
        var job=pendingProposal;var detail=ConceptPlan.coord(job.destination);
        detail.addProperty("proposal_id",job.id);detail.addProperty("parent",job.parent.id);
        detail.addProperty("resumes",job.resumes);detail.addProperty("outcome",outcome);
        detail.addProperty("observation_units",world.observations()-expansionObservationStart);
        var parent=job.parent;
        if(parent.cursor>=parent.proposals.size()) frontier.remove(parent);
        else parent.nextExpansion=expansionEnd(parent)+parent.expansionCost;
        expansionObservationStart=-1;
        pendingProposal=null;replayEvent("proposal_completed",detail);
    }
    private void enqueue(Branch branch,double from) {
        branch.expansionCost=Math.max(MIN_EXPANSION_COST,priority(branch));
        branch.nextExpansion=from+branch.expansionCost;
        frontier.add(branch);
    }
    private double expansionEnd(Branch branch) {
        if(expansionObservationStart<0) return branch.nextExpansion;
        // Charge observations across yields. A new tip inherits its parent's
        // charged virtual time, so branching cannot erase the cost of past work.
        double observations=(world.observations()-expansionObservationStart)/OBSERVATIONS_PER_WORK_UNIT;
        return branch.nextExpansion+branch.expansionCost*observations;
    }
    private double distanceToGoal(BlockPos p) { return goal==null ? 0 : Math.sqrt(p.getSquaredDistance(goal)); }
    private boolean isGoal(BlockPos p) { return goal!=null && p.equals(goal); }
    private double priority(Branch b) {
        return b.cost+(conceptGoal && goal==null && b.perception!=null && b.perception.attention()!=null
            ? b.perception.attention().priorityPenalty() : .15*distanceToGoal(b.p()));
    }
    private void accept(Branch parent,GrowEdge edge) {
        if(parent.acceptance==null)parent.acceptance=new EdgeWork(parent,edge);
        parent.acceptance.run();
        parent.acceptance=null;
    }
    /** One staged acceptance transaction. A tick yield never recreates completed states, IDs or logs. */
    private final class EdgeWork {
        final Branch parent;GrowEdge edge;String stage="spacing";
        DiffuserPerception.Cursor perceptionCursor;DiffuserPerception.Trace perception;
        ConceptTrace.Cursor conceptCursor;List<ConceptTrace.Phase> phases;
        final ArrayList<Branch> assessed=new ArrayList<>();Branch child;
        int logBranch,logUpdate,assessmentCursor,considerationCursor;
        EdgeWork(Branch parent,GrowEdge edge){this.parent=parent;this.child=parent;this.edge=edge;}
        void run() {
            if(stage.equals("spacing")) {
                if(conceptGoal&&(!edge.travel()||!edge.breaks().isEmpty()||!edge.requiredSupports().isEmpty())) {
                    rejected++;lastReason="concept-goal navigation only accepts unedited travel corridors";return;
                }
                if(edge.travel()&&blockedTravel.contains(new TravelSegment(edge.from(),edge.to()))){rejected++;return;}
                if(parent.perception!=null)edge=conceptGoal?DiffuserPerception.spaced(edge,world,seed):DiffuserPerception.dense(edge,world);
                perceptionCursor=new DiffuserPerception.Cursor(parent.perception,edge,parent.removed,parent.placed,
                    state->recordView(parent,state),conceptGoal,conceptGoal&&(parent.edge==null||parent.edge.skill()!=edge.skill()),
                    fieldGoal?ConceptGrowSearch.this::usableFieldPose:null);
                stage="perception";
            }
            if(stage.equals("perception")){perception=perceptionCursor.run(world);edge=perceptionCursor.prefix();stage="source eligibility";}
            if(stage.equals("source eligibility")) {
                if(conceptGoal&&goal==null&&perception.at(edge.from())!=null) {
                    var look=new Branch(parent.id,parent.parent,parent.node,parent.edge,parent.score,parent.removed,
                        parent.startTriggers,parent.updates,perception.at(edge.from()));
                    considerConcept(look);if(!conceptCandidates.isEmpty())return;
                }
                conceptCursor=new ConceptTrace.Cursor(edge,parent.edge,parent.score,goal,parent.removed,concepts,perception);stage="concept intervals";
            }
            if(stage.equals("concept intervals")) {
                phases=conceptCursor.run(world);stage="branches";
                if(inspectionEnabled)for(var phase:phases)for(var update:phase.updates())if(update.perception()!=null) {
                    var observation=frozenObservations.get(observerKey(parent,update.perception()));
                    if(observation!=null){observation.add("route_concepts",update.score().json());observation.addProperty("requested_motor",update.motor().name());observation.add("node_triggers",update.json().get("node_triggers").deepCopy());}
                }
                explore(parent,phases);
            }
            if(stage.equals("branches")) {
                world.checkpoint();
                for(var phase:phases) {
                    var segment=phase.edge();var score=phase.score();String unavailable=MotorAssociations.unavailable(segment,Set.of());
                    if(!unavailable.isEmpty()) {
                        rejected++;lastReason=unavailable;var detail=ConceptPlan.coord(segment.to());detail.addProperty("parent",parent.id);
                        detail.addProperty("skill",segment.skill().name());detail.addProperty("reason",unavailable);replayEvent("proposal_rejected",detail);return;
                    }
                    if(!Double.isFinite(score.total())||ancestryContains(child,segment.to())){rejected++;return;}
                    var edits=new HashSet<>(child.removed);edits.addAll(segment.breaks());
                    if(segment.skill()==GrowEdge.Skill.BRIDGE)edits.removeAll(segment.requiredSupports());
                    var node=new ConceptNodeGenerator.Node(segment.evidence().getLast(),0,"concept/skill extent");
                    child=new Branch(nextId++,child,node,segment,score,edits,phase.startTriggers(),phase.updates(),perception.at(segment.to()));assessed.add(child);
                }
                stage="logging";
            }
            if(stage.equals("logging")) {
                while(logBranch<assessed.size()) {
                    var branch=assessed.get(logBranch);
                    while(logUpdate<branch.updates.size()) {
                        world.checkpoint();int i=logUpdate++;var update=branch.updates.get(i);
                        if(replay!=null&&!replay.closed()) {
                            var data=update.json();data.addProperty("id",branch.id);data.addProperty("parent",branch.parent.id);
                            data.addProperty("skill",update.motor().name());data.addProperty("command",branch.edge.command());data.addProperty("update_index",i);
                            data.addProperty("node_boundary", (i==0 && branch.parent==root) || !update.changes().isEmpty());
                            data.add("from",ConceptPlan.coord(branch.edge.from()));data.add("to",ConceptPlan.coord(branch.edge.to()));
                            replay.eventAt("route_concept_update",ticks,data,update.observedNanos());
                        }
                    }
                    logBranch++;logUpdate=0;
                }
                while(assessmentCursor<assessed.size()) {
                    world.checkpoint();trace("route_assessed",assessed.get(assessmentCursor++),"hypothetical concept/skill assessment");
                }
                stage="eligibility and commit";
            }
            world.checkpoint();
            var score=child.score;
            BlockPos bearing=normalized(child.edge.to().subtract(child.edge.from()));
            Key key=new Key(child.p(),child.edge.skill(),bearing,score.concepts().get("TUNNELING").activation()>0,child.removed,child.placed,
                child.perception==null ? "" : child.perception.signature());
            if (visited.getOrDefault(key,Double.POSITIVE_INFINITY)<=child.cost+1e-8) { rejected++; lastReason="dominated duplicate";
                trace("route_rejected", child, lastReason); return; }
            if(conceptGoal && goal==null)while(considerationCursor<assessed.size()) {
                considerConcept(assessed.get(considerationCursor));considerationCursor++;
                if(!conceptCandidates.isEmpty())return;
            }
            visited.put(key,child.cost);
            if (isGoal(child.p())) {
                winner=child;
                trace("route_selected",child,"first feasible goal candidate");
                return;
            }
            enqueue(child,expansionEnd(parent));
            trace("route_retained",child,"eligible for cost-weighted expansion");
        }
    }
    private void considerConcept(Branch branch) {
        BlockPos p=branch.p();
        retainObservation(branch,branch.perception);
        String signature=branch.perception==null ? "" : observerKey(branch,branch.perception);
        var considered=ConceptPlan.coord(p);considered.addProperty("route_id",branch.id);considered.addProperty("prefix_cost",branch.cost);
        considered.add("prefix",explorationPrefix(branch));considered.addProperty("attempt",attempts);
        // The cooperative world adapter can yield during the checks below. An
        // interrupted consideration is evidence too, but it has no final verdict yet.
        considered.addProperty("decision","consideration interrupted before eligibility was established");
        if(!signature.isEmpty())conceptConsiderations.put(signature,considered);
        if(conceptCandidates.size()>=MAX_CONCEPT_CANDIDATES) {considered.addProperty("decision","candidate window full before consideration");return;}
        if(!usableStanding(p)) {
            considered.addProperty("decision","not a usable standing position");return;
        }
        if(branch.perception!=null&&branch.perception.attention()!=null) {
            var attention=branch.perception.attention();
            if(!attention.reached()){considered.addProperty("decision","attended CLOSE("+goalConcept.id()+") below completion threshold or insufficient current coverage");return;}
            considered.add("attended_region",attention.region().json());
        } else if(!goalConcept.qualifies(world.features(p))) {
            considered.addProperty("decision","below goal activation threshold");return;
        }
        var existing=conceptCandidates.get(p);
        if(existing!=null && existing.cost<=branch.cost) {considered.addProperty("decision","qualified; equal or cheaper route retained at same coordinate");return;}
        considered.addProperty("decision","qualified candidate");
        conceptCandidates.put(p,branch);
        trace("concept_candidate",branch,goalConcept.id()+" activation reached its shared threshold at a walkable diffuser position");
    }
    private boolean usableStanding(BlockPos p) {
        return world.known(p)&&world.passable(p)&&world.passable(p.up())&&world.support(p.down())&&world.dry(p)&&world.dry(p.up());
    }
    private boolean usableFieldPose(DiffuserPerception.State state) {
        if(state.attention()==null||!state.attention().reached())return false;
        var eye=state.pose().eye();return usableStanding(BlockPos.ofFloored(eye.x,eye.y-state.pose().eyeHeight(),eye.z));
    }
    private String selectionPolicy() {return "first_usable_approach";}
    private void chooseConcept() {
        var candidates=new ArrayList<>(conceptCandidates.values());
        winner=candidates.getFirst(); goal=winner.p();
        world.slice(Long.MAX_VALUE,winner.removed,winner.placed);
        selectedConceptActivation=winner.perception==null ? goalConcept.activation(world.features(goal)) : winner.perception.activation(goalConcept);
        trace("route_selected",winner,selectionPolicy()+" "+goalConcept.id()+" destination from "+candidates.size()+" qualifying diffuser positions");
        JsonObject selected=ConceptPlan.coord(goal); selected.addProperty("activation",selectedConceptActivation);
        selected.addProperty("candidate_count",candidates.size()); selected.addProperty("threshold",goalConcept.threshold());
        selected.addProperty("goal_concept",goalConcept.id());
        selected.addProperty("route_id",winner.id);selected.addProperty("parent",winner.parent==null ? 0 : winner.parent.id);
        selected.addProperty("prefix_cost",winner.cost);selected.addProperty("seed",seed);
        selected.addProperty("selection_policy",selectionPolicy());
        if(winner.perception!=null&&winner.perception.attention()!=null)selected.add("attended_region",winner.perception.attention().region().json());
        if(winner.perception!=null) {
            selected.add("selected_view",winner.perception.summary());
            selected.addProperty("virtual_ms",winner.perception.virtualMs());
            // Freeze the actual chosen observer's last sample, never recast from the live BODY.
            selected.add("view",winner.perception.view().deepCopy());
            var activations=new JsonObject();var v=winner.perception.values();
            activations.addProperty("LOG",v.log());activations.addProperty("LEAVES",v.leaves());activations.addProperty("WATER",v.water());
            activations.addProperty("SURFACE",v.surface());activations.addProperty("CAVE",v.cave());
            winner.perception.spatialValues().forEach(activations::addProperty);selected.add("visual_activations",activations);
            if(replay!=null) selected.add("selected_view_artifact",replay.captureSelectedView(ticks,selected));
        }
        try { freezeDiffusers(selected); }
        catch(RuntimeException archiveError) {
            frozenArchiveState="failed";frozenArchiveError=archiveError.toString();
            var detail=new JsonObject();detail.addProperty("reason",frozenArchiveError);replayEvent("diffuser_archive_failed",detail);
            org.slf4j.LoggerFactory.getLogger(getClass()).warn("Could not freeze diffuser inspection archive; keeping selected navigation route",archiveError);
        }
        if(!frozenArchive.isEmpty())selected.addProperty("frozen_diffuser_archive",frozenArchive);
        replayEvent("concept_destination_selected",selected);
        replayEvent(goalConcept.id().toLowerCase(java.util.Locale.ROOT)+"_destination_selected",selected);
        frontier.clear();
        stop("preview","first usable concept approach accepted; planning succeeded without post-search validation");
    }
    private void freezeDiffusers(JsonObject selected) {
        if(replay==null || winner.perception==null || !frozenArchive.isEmpty()) return;
        var archive=new JsonObject();archive.add("selection",selected.deepCopy());archive.addProperty("dimension","minecraft:overworld");
        archive.add("start",ConceptPlan.coord(start));
        archive.add("decisions",frozenDecisions.deepCopy());var observations=new JsonArray();
        var eligible=new HashSet<String>();for(var b:conceptCandidates.values()) if(b.perception!=null)eligible.add(observerKey(b,b.perception));
        String chosen=observerKey(winner,winner.perception);
        // The chosen look may exist at the root even when no movement was proposed.
        retainObservation(winner,winner.perception);
        for(var entry:frozenObservations.entrySet()) {
            var record=entry.getValue().deepCopy();String signature=entry.getKey();
            var consideration=conceptConsiderations.get(signature);
            if(consideration!=null) {
                record.add("consideration",consideration.deepCopy());record.add("prefix",consideration.get("prefix").deepCopy());
                record.add("route_id",consideration.get("route_id").deepCopy());record.add("prefix_cost",consideration.get("prefix_cost").deepCopy());
                record.addProperty("decision",consideration.has("decision") ? consideration.get("decision").getAsString()
                    : "consideration interrupted before eligibility was established");
            } else {
                record.addProperty("decision","intermediate observation; not a selectable route boundary");
                var proposalDecisions=new JsonArray();
                for(var d:frozenDecisions) {
                    var row=d.getAsJsonObject();
                    if(row.has("attempt")&&row.get("attempt").equals(record.get("attempt")))proposalDecisions.add(row.deepCopy());
                }
                record.add("proposal_decisions",proposalDecisions);
            }
            if(eligible.contains(signature))record.addProperty("decision",signature.equals(chosen)?"selected destination":!fieldGoal
                ?"qualified and eligible; not selected by seeded random draw":"qualified interaction stance; a simpler approach was selected");
            else if(consideration!=null && consideration.has("decision") && consideration.get("decision").getAsString().equals("qualified candidate"))
                record.addProperty("decision","qualified; superseded by another route or observer at same coordinate");
            record.addProperty("selected",signature.equals(chosen));record.remove("observer_signature");observations.add(record);
            if(!conceptGoal && signature.equals(chosen))record.addProperty("decision","selected feet-coordinate route endpoint");
        }
        if(conceptGoal) {
            var rawViews=new JsonObject();
            for(var entry:observations) {
                var observation=entry.getAsJsonObject();String id=observation.getAsJsonObject("diffuser").get("source_sample_id").getAsString();
                if(!rawViews.has(id))rawViews.add(id,observation.get("view"));
                observation.remove("view");observation.addProperty("view_ref",id);
            }
            archive.add("raw_views",rawViews);
        }
        archive.add("observations",observations);archive.addProperty("observation_count",observations.size());
        frozenExplorationGraph=com.wavy.andynative.record.FrozenExplorationGraph.from(archive);
        archive.add("exploration_graph",frozenExplorationGraph.deepCopy());
        frozenArchive=com.wavy.andynative.record.FrozenDiffuserArchive.archivePath(replay.path()).toString();frozenArchiveState="pending";
        com.wavy.andynative.record.FrozenDiffuserArchive.freeze(replay.path(),archive).whenComplete((path,error)->{
            if(error==null)frozenArchiveState="written";else {frozenArchiveError=error.toString();frozenArchiveState="failed";}
        });
    }
    private List<BlockPos> proposals(Branch b) {
        var random=new Random(seed^Long.rotateLeft(b.id,17)); // Stable even if surface reads yield during generation.
        BlockPos p=b.p(); LinkedHashSet<BlockPos> out=new LinkedHashSet<>();
        if(goal==null) {
            // Broad radial discovery remains available alongside evidence-led attention proposals.
            for(int length:new int[]{2,4,8}) for(int i=0;i<8;i++) {
                double angle=i*Math.PI/4;
                BlockPos flat=p.add((int)Math.round(length*Math.cos(angle)),0,(int)Math.round(length*Math.sin(angle)));
                out.add(flat); BlockPos top=world.surface(flat.getX(),flat.getZ()); if(top!=null) out.add(top);
            }
            for(int i=0;i<12;i++) {
                double angle=random.nextDouble()*Math.PI*2; int length=2+random.nextInt(23);
                BlockPos flat=p.add((int)Math.round(length*Math.cos(angle)),0,(int)Math.round(length*Math.sin(angle)));
                out.add(flat); BlockPos top=world.surface(flat.getX(),flat.getZ()); if(top!=null) out.add(top);
            }
            var proposals=new ArrayList<>(out.stream().filter(q -> !q.equals(p) && within(q)).toList());
            java.util.Collections.shuffle(proposals,random);
            // Warm-start with observed target geometry. These are proposals, never
            // assumed stances: the same terrain/motor checks still build each edge.
            var attention=b.perception==null ? null : b.perception.attention();
            if(fieldGoal && attention!=null && attention.lead()!=null) {
                var target=attention.lead();
                var directed=new LinkedHashSet<BlockPos>();
                double gap=Math.sqrt(p.getSquaredDistance(target));
                if(gap>8) {
                    double scale=8/gap;var towards=new BlockPos((int)Math.round(p.getX()+(target.getX()-p.getX())*scale),p.getY(),(int)Math.round(p.getZ()+(target.getZ()-p.getZ())*scale));
                    directed.add(towards);var top=world.surface(towards.getX(),towards.getZ());if(top!=null)directed.add(top);
                }
                var nearby=new ArrayList<BlockPos>();
                for(int[] offset:new int[][]{{2,0},{-2,0},{0,2},{0,-2},{1,1},{1,-1},{-1,1},{-1,-1}}) {
                    var flat=new BlockPos(target.getX()+offset[0],p.getY(),target.getZ()+offset[1]);nearby.add(flat);
                    var top=world.surface(flat.getX(),flat.getZ());if(top!=null)nearby.add(top);
                }
                nearby.sort(Comparator.comparingDouble(p::getSquaredDistance));directed.addAll(nearby);directed.addAll(proposals);
                return directed.stream().filter(q->!q.equals(p)&&within(q)).toList();
            }
            return proposals;
        }
        // Structural patterns warm-start proposals; coordinates are relative, geometry must still pass.
        out.add(goal);
        addVerticalProposals(p,out);
        out.add(new BlockPos(goal.getX(),p.getY(),goal.getZ()));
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
    private void addVerticalProposals(BlockPos from,Set<BlockPos> proposals) {
        int dy=goal.getY()-from.getY();
        if(dy==0) return;

        var steps=new ArrayList<BlockPos>();
        int stepY=Integer.signum(dy);
        double remaining=from.getSquaredDistance(goal);
        for(int dx=-1;dx<=1;dx++) for(int dz=-1;dz<=1;dz++) {
            if(dx==0 && dz==0) continue;
            BlockPos step=from.add(dx,stepY,dz);
            if(within(step) && step.getSquaredDistance(goal)<remaining && usableStanding(step)) steps.add(step);
        }
        if(dy<0) {
            BlockPos shaft=from.down(Math.min(2,-dy));
            if(within(shaft) && world.support(shaft.down()) && world.dry(shaft) && world.dry(shaft.up()))
                steps.add(shaft);
        }
        // Rank supported height changes by 3D progress. The usual motor and
        // corridor checks still decide whether the connection is executable.
        steps.sort(Comparator.comparingDouble(goal::getSquaredDistance));
        proposals.addAll(steps);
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
    private void freezeCoordinateExploration() {
        if(!inspectionEnabled || conceptGoal || winner==null || winner.perception==null || replay==null || !frozenArchive.isEmpty())return;
        var selected=ConceptPlan.coord(goal);selected.addProperty("goal_concept","COORDINATE");
        selected.addProperty("selection_kind","feet_coordinate");selected.addProperty("selection_policy","first_feasible_coordinate_route");
        selected.addProperty("activation",0);selected.addProperty("threshold",0);selected.addProperty("candidate_count",1);
        selected.addProperty("route_id",winner.id);selected.addProperty("seed",seed);selected.addProperty("prefix_cost",winner.cost);
        selected.add("selected_view",winner.perception.summary());selected.add("view",winner.perception.view().deepCopy());
        try {freezeDiffusers(selected);}
        catch(RuntimeException error) {frozenArchiveState="failed";frozenArchiveError=error.toString();}
    }
    private void beginVerification() {
        freezeCoordinateExploration();
        frontier.clear();
        state="verifying"; verification=world.observedCells(); verificationFeatures=world.observedFeatures();
        verificationViews=world.observedViews();verificationViewCursor=0;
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
        if(verificationCursor>=verification.size() && verificationFeatureCursor>=verificationFeatures.size()) {
            count=0;
            while(verificationViewCursor<verificationViews.size() && count++<4 && System.nanoTime()<=deadline)
                if(!world.viewUnchanged(verificationViews.get(verificationViewCursor++))) {
                    winner=null;stop("terrain_changed","diffuser view changed; start a fresh preview");return;
                }
        }
        if (verificationCursor>=verification.size() && verificationFeatureCursor>=verificationFeatures.size()
            && verificationViewCursor>=verificationViews.size())
            stop("preview","goal route found; perception unchanged; travel is a hypothesis, motors not executed");
        else if (verificationTicks>300) { winner=null; stop("search_limit","final validation budget reached"); }
    }

    public JsonObject snapshot(String requestId,String dimension) {
        JsonObject result=new JsonObject(); result.addProperty("schema","andy_concept_grow_v1");
        result.addProperty("request_id",requestId); result.addProperty("session_id",requestId); result.addProperty("revision",revision);
        if(goal!=null) result.add("goal",ConceptPlan.coord(goal));
        if(conceptGoal) {
            String prefix=goalConcept.id().toLowerCase(java.util.Locale.ROOT);
            result.addProperty("goal_concept",goalConcept.id()); result.addProperty("concept_threshold",goalConcept.threshold());
            result.addProperty("concept_candidate_count",conceptCandidates.size());
            result.addProperty(prefix+"_threshold",goalConcept.threshold());result.addProperty(prefix+"_candidate_count",conceptCandidates.size());
            result.addProperty("target_selection",selectionPolicy());
            if(fieldGoal) {
                result.addProperty("arrival_contract","attended_concept_field_threshold");
                if(winner!=null)result.add("attended_region",winner.perception.attention().region().json());
            }
            result.addProperty("concept_selection_attempt_window",0);
            result.addProperty("post_search_validation",false);
            result.addProperty("concept_evidence_source",world.vision()==null?"provided_position_features":"branch_7x7_view_stream");
            if(winner!=null) {
                result.addProperty("selected_concept_activation",selectedConceptActivation);
                if(winner.perception!=null&&winner.perception.attention()!=null)result.addProperty("selected_close_activation",winner.perception.attention().close());
                result.addProperty("selected_"+prefix+"_activation",selectedConceptActivation);
            }
        }
        result.addProperty("seed",seed); result.addProperty("state",state); result.addProperty("reason",reason);
        result.addProperty("last_decision",state.equals("verifying") ? validationReason : lastReason);
        result.addProperty("executed",false); result.addProperty("voxel_search_used",false); result.addProperty("coordinate_contract","feet_block");
        result.addProperty("concept_source",world.vision()==null ? "loaded_world_with_predicted_edits" : "branch_7x7_view_stream");
        result.addProperty("perception_samples",world.viewCount());
        result.addProperty("proposal_resumes",proposalResumes);
        if(pendingProposal!=null){
            result.addProperty("pending_proposal_id",pendingProposal.id);result.addProperty("pending_stage",pendingProposal.stage());
            var work=pendingProposal.parent.acceptance;
            if(work!=null){
                if(work.perceptionCursor!=null)result.addProperty("pending_sample_cursor",work.perceptionCursor.sampleCursor());
                if(work.conceptCursor!=null)result.addProperty("pending_concept_interval",work.conceptCursor.index);
                result.addProperty("pending_candidate_cursor",work.considerationCursor);
            }
        }
        result.addProperty("perception_policy",conceptGoal ? "seeded_distance_time_refresh_forced_turn_motor_endpoint" : "independent_branch_history_shared_7x7_eye_sensor");
        result.addProperty("branch_selection","inverse_cost_weighted_expansion");
        if(conceptGoal && fieldGoal) {
            result.addProperty("attention_concept",goalConcept.id());
            result.addProperty("attention_evidence","branch_perception_history");
        }
        result.addProperty("cost_policy","physical_work_plus_largest_active_concept_cost");
        var names=new JsonArray(); concepts.names().forEach(names::add); result.add("concept_names",names);
        var motors=new JsonArray(); MotorAssociations.names().forEach(motors::add); result.add("motor_names",motors);
        if (replay != null) result.addProperty("concept_replay_log", replay.path().toString());
        if(replay!=null && replay.selectedViewArtifact()!=null) result.add("selected_view_artifact",replay.selectedViewArtifact());
        if(!frozenArchive.isEmpty()) {result.addProperty("frozen_diffuser_archive",frozenArchive);result.addProperty("frozen_diffuser_archive_state",frozenArchiveState);
            if(!frozenArchiveError.isEmpty())result.addProperty("frozen_diffuser_archive_error",frozenArchiveError);}
        if(frozenExplorationGraph!=null)result.add("frozen_exploration_graph",frozenExplorationGraph.deepCopy());
        result.addProperty("travel_policy","macro_corridor_checked");
        result.addProperty("node_policy","motor_or_direction_switch");
        result.addProperty("optimality_proven",false);
        result.addProperty("ticks",ticks); result.addProperty("attempts",attempts); result.addProperty("rejected",rejected);
        result.addProperty("cache_hits",cacheHits);
        result.addProperty("goal_selection","first_feasible");
        result.addProperty("observations",world.observations()); result.addProperty("active",frontier.size());
        result.addProperty("acceptance",1); result.addProperty("best_cost",winner==null ? -1 : winner.cost);
        result.addProperty("found",winner!=null); result.addProperty("dimension",dimension);
        var best=winner!=null ? winner : frontier.stream().min(Comparator.comparingDouble(this::priority)).orElse(root);
        result.addProperty("display_cost",best.cost);
        if(best.perception!=null) result.add("diffuser",best.perception.summary());
        result.add("predicted_restorations",world.predictedRepairs(best.removed));
        JsonArray candidates=new JsonArray();
        frontier.stream().sorted(EXPANSION_ORDER).limit(12).forEach(b -> candidates.add(candidate(b,"active","")));
        result.add("candidate_states",candidates);
        JsonArray route=new JsonArray(), steps=new JsonArray();
        var path=path(best);
        var decisions=boundaries(path);
        var checkpoints=compact(path,decisions);
        for(int i=0;i<checkpoints.size();i++) {
            var b=checkpoints.get(i); JsonObject n=ConceptPlan.coord(b.p()); n.addProperty("id",b.id);
            String why=b==root ? "source" : isGoal(b.p()) ? "goal" : b.node.reason();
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
            if(b.edge.travel() || b.edge.skill()==GrowEdge.Skill.BRIDGE) e.add("motor_intent",TravelIntent.json(b.edge));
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
        c.addProperty("dislike",b.dislike); c.addProperty("remaining_estimate",.15*distanceToGoal(b.p()));
        c.add("predicted_restorations",world.predictedRepairs(b.removed));
        if(b.expansionCost>0) {
            c.addProperty("expansion_cost",b.expansionCost);
            c.addProperty("virtual_finish",b.nextExpansion);
        }
        if(b.score!=null) { c.add("assessment",b.score.json()); c.addProperty("skill",b.edge.skill().name()); }
        if(b.perception!=null) c.add("diffuser",b.perception.summary());
        return c;
    }
    private void recordView(Branch branch,DiffuserPerception.State perception) {
        retainObservation(branch,perception);
        if(replay==null || replay.closed()) return;
        if(!loggedObservers.add(observerKey(branch,perception)))return;
        long source=perception.view().get("sample_id").getAsLong();
        if(loggedRawViews.add(source)) {
            var raw=new JsonObject();raw.addProperty("source_sample_id",source);raw.add("view",perception.view().deepCopy());replayEvent("diffuser_raw_view",raw);
        }
        var data=perception.summary();data.addProperty("id",branch.id);data.addProperty("parent",branch.parent==null?0:branch.parent.id);
        replayEvent("diffuser_perception_sample",data);
    }
    private void retainObservation(Branch branch,DiffuserPerception.State perception) {
        if(!inspectionEnabled || perception==null || !frozenArchive.isEmpty())return;
        var view=perception.view();var eye=perception.pose().eye();
        var feet=BlockPos.ofFloored(eye.x,eye.y-perception.pose().eyeHeight(),eye.z);
        String key=observerKey(branch,perception);
        if(frozenObservations.containsKey(key))return;
        var record=ConceptPlan.coord(feet);record.addProperty("observation_id",frozenObservations.size()+1);
        record.addProperty("observer_signature",perception.signature());record.addProperty("route_id",branch.id);
        record.addProperty("parent",branch.parent==null?0:branch.parent.id);record.addProperty("attempt",attempts);
        record.addProperty("prefix_cost",branch.cost);record.add("prefix",explorationPrefix(branch));
        record.addProperty("activation",conceptGoal?perception.activation(goalConcept):0);record.addProperty("virtual_ms",perception.virtualMs());
        record.add("diffuser",perception.summary());record.add("view",view.deepCopy());
        var activation=new JsonObject();var v=perception.values();activation.addProperty("LOG",v.log());activation.addProperty("LEAVES",v.leaves());
        activation.addProperty("WATER",v.water());activation.addProperty("SURFACE",v.surface());activation.addProperty("CAVE",v.cave());
        perception.spatialValues().forEach(activation::addProperty);record.add("visual_activations",activation);
        if(branch.score!=null && branch.p().equals(feet)) {
            record.add("route_concepts",branch.score.json());record.addProperty("requested_motor",branch.edge.skill().name());
        }
        frozenObservations.put(key,record);
    }
    private static String observerKey(Branch branch,DiffuserPerception.State perception) {
        return branch.id+":"+perception.signature()+":"+perception.virtualMs();
    }
    private static List<Branch> path(Branch b) { List<Branch> out=new ArrayList<>(); for(;b!=null;b=b.parent) out.addFirst(b); return out; }
    private static Map<Long,List<String>> boundaries(List<Branch> path) {
        Map<Long,List<String>> reasons=new LinkedHashMap<>();
        var rule=new NodeBoundaryRule();
        for(int i=0;i+1<path.size();i++) {
            var b=path.get(i); var outgoing=path.get(i+1);
            var found=new LinkedHashSet<>(rule.observe(outgoing.edge));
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
        if(state.equals("terrain_changed") || goal!=null && !within(goal) || state.equals("cancelled")
            && (reason.startsWith("world") || reason.startsWith("BODY left"))) {
            graph.addProperty("clear",true); return graph;
        }
        LinkedHashMap<Long,Branch> display=new LinkedHashMap<>(); Map<Long,Integer> colors=new HashMap<>();
        if(running()) {
            frontier.stream().sorted(EXPANSION_ORDER).limit(24)
                .forEach(b -> addPath(display,colors,b,0x707C94B5));
        }
        addPath(display,colors,best,0xFF7CFF9B);
        JsonArray nodes=new JsonArray(), edges=new JsonArray(); Map<Long,Integer> indices=new HashMap<>();
        for(var entry:display.entrySet()) {
            var b=entry.getValue(); indices.put(entry.getKey(),nodes.size()); JsonObject n=ConceptPlan.coord(b.p());
            n.addProperty("id",b.id); n.addProperty("color",b==root ? 0xFF55E6FF : isGoal(b.p()) ? 0xFFFFD740 : colors.get(b.id)); nodes.add(n);
        }
        if(goal!=null && display.values().stream().noneMatch(b -> isGoal(b.p()))) {
            JsonObject n=ConceptPlan.coord(goal); n.addProperty("id",0); n.addProperty("color",0xFFFFD740); nodes.add(n);
        }
        for(var b:display.values()) if(b.parent!=null) {
            // Compact each displayed branch path while sharing IDs; skip internal straight-run samples.
            var p=compact(path(b)); int at=p.indexOf(b); if(at<=0) continue;
            Branch before=p.get(at-1); if(!indices.containsKey(before.id)) continue;
            JsonObject e=new JsonObject(); e.addProperty("from",indices.get(before.id)); e.addProperty("to",indices.get(b.id));
            e.addProperty("state",b==best ? "selected" : frontier.contains(b) ? "active" : "prefix");
            e.addProperty("color",colors.get(b.id)); e.addProperty("label",b.edge.skill().name()); edges.add(e);
        }
        graph.add("nodes",nodes); graph.add("edges",edges); return graph;
    }
    private static void addPath(Map<Long,Branch> display,Map<Long,Integer> colors,Branch end,int color) {
        for(var b:compact(path(end))) { display.putIfAbsent(b.id,b); colors.put(b.id,color); }
    }
}
