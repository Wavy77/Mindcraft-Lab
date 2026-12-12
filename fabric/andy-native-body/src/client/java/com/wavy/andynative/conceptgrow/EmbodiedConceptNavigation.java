package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import com.wavy.andynative.control.*;
import com.wavy.andynative.perception.*;
import com.wavy.andynative.conceptpath.ConceptWorld;
import com.wavy.andynative.conceptcore.ExplorationPolicy;
import com.wavy.andynative.conceptpath.ConceptPlan;
import com.wavy.andynative.planner.LocalTraversalPlanner;
import java.util.*;
import java.util.function.Consumer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.*;

/** Named getto/geto: actual-eye OFF -> turn vision -> follow improvement or random local walking. */
public final class EmbodiedConceptNavigation {
    private final MotorIntentBus bus;
    private final EmbodiedConceptObserver observer;
    private final Consumer<JsonObject> publish;
    private final Map<BlockPos,Integer> visits=new HashMap<>();
    private final List<Direction> samples=new ArrayList<>();
    private Random random=new Random(0);
    private SpatialConcept goal;
    private Object world;
    private String id="",taskName="geto",state="idle",reason="",phase="idle",mode="following";
    private BlockPos from,target;
    private Vec3d lastPosition,scanOrigin;
    private long started,progressAt,scanRevision;
    private float scanStartYaw;
    private double baselineOff,previousOff=1;
    private int scanIndex,randomRemaining;
    private boolean scanning;
    private boolean alignmentEnabled=true;
    private boolean useLocalTraversal;
    private BlockPos localTreeTarget;
    private TreeLocalRoute localRoute;
    public boolean alignmentEnabled() { return alignmentEnabled; }
    public void alignmentEnabled(boolean enabled) {alignmentEnabled=enabled;observer.alignmentEnabled(enabled);}
    private JsonArray directions=new JsonArray();
    record Direction(BlockPos feet,float yaw,double off,double close,int visits,double turn,double activation) {}

    public EmbodiedConceptNavigation(MotorIntentBus bus,EmbodiedConceptObserver observer,Consumer<JsonObject> publish) {
        this.bus=bus;this.observer=observer;this.publish=publish;
    }
    public void start(MinecraftClient client,String name,String requestId,long now) {
        start(client,name,requestId,now,"geto");
    }
    public void start(MinecraftClient client,String name,String requestId,long now,String task) {
        start(client, name, requestId, now, task, true);
    }
    void start(MinecraftClient client,String name,String requestId,long now,String task,boolean learnedArrival) {
        start(client, name, requestId, now, task, learnedArrival, false);
    }
    void start(MinecraftClient client,String name,String requestId,long now,String task,boolean learnedArrival,
        boolean useLocalTraversal) {
        var concept=SpatialConcept.named(name);
        if(!Set.of("geto","conceptgrow_navigation").contains(task))throw new IllegalArgumentException("Unsupported concept task");
        cancel("replaced_by_concept_goal");
        goal=concept;id=requestId;taskName=task;world=client==null?null:client.world;state="running";phase="observing";reason="sensing_at_body";
        random=new Random(requestId.hashCode());visits.clear();samples.clear();target=null;scanning=false;randomRemaining=0;
        this.useLocalTraversal = useLocalTraversal;
        localTreeTarget = null;
        localRoute = null;
        directions=new JsonArray();started=progressAt=now;lastPosition=null;previousOff=1;
        if(client==null||client.player==null||client.world==null){finish("failed","BODY_WORLD_UNAVAILABLE");return;}
        visits.put(client.player.getBlockPos(),1);observer.goal(goal.id());observer.learnedArrivalActive(learnedArrival);publish.accept(status());
    }
    public boolean active() {return state.equals("running");}
    boolean arrived(long now) {return active() && observer.reached(now);}
    public void cancel(String why) {if(active())finish("cancelled",why);}
    public void pauseForSafety(long elapsed) {if(active()){started+=elapsed;progressAt+=elapsed;bus.clearIntent(MotorSource.AUTONOMOUS);
        if (localRoute != null) localRoute.pause(elapsed);
    }}
    BlockPos localTreeTarget() { return localTreeTarget; }
    boolean localTreeRouteRejected() {
        if (localRoute == null || localRoute.result() == null) return false;
        return switch (localRoute.result().status()) {
            case INVALID_GOAL, NO_ROUTE, SEARCH_LIMIT -> true;
            default -> false;
        };
    }
    void localTreeTarget(BlockPos next) {
        if (!useLocalTraversal || Objects.equals(localTreeTarget, next)) return;
        localTreeTarget = next;
        localRoute = next == null ? null : new TreeLocalRoute();
        target = null;
        scanning = false;
        randomRemaining = 0;
    }
    public void tick(MinecraftClient client,long now) {
        tick(client,now,true);
    }
    /** Harvest retains embodied steering until a physical interaction can take ownership. */
    public void tickForInteraction(MinecraftClient client,long now) {tick(client,now,false);}
    private void tick(MinecraftClient client,long now,boolean completeAtClose) {
        if(!active())return;
        if(client.player==null || client.world!=world) {finish("failed","BODY_WORLD_CHANGED");return;}
        if(now-started>120_000_000_000L) {finish("failed","CONCEPT_EXPLORATION_TIMEOUT");return;}
        if(completeAtClose&&arrived(System.currentTimeMillis())) {finish("succeeded",observer.usesLearnedArrival() ? "LEARNED_CLOSE_THRESHOLD_REACHED" : "CLOSE_THRESHOLD_REACHED");return;}
        if (localRoute != null) {
            tickLocalRoute(client, now);
            return;
        }
        if(!observer.fresh(System.currentTimeMillis())) {bus.clearIntent(MotorSource.AUTONOMOUS);phase="waiting_for_observation";return;}
        var position=client.player.getEntityPos();
        if(lastPosition==null || position.squaredDistanceTo(lastPosition)>.04) {lastPosition=position;progressAt=now;}
        if(target!=null && now-progressAt>3_000_000_000L) {
            visits.merge(target,4,Integer::sum);target=null;randomRemaining=0;progressAt=now;reason="blocked_step_resampled";
        }
        if(target!=null) {
            var progress=TravelIntent.progress(from.getX()+.5,from.getZ()+.5,target.getX()+.5,target.getZ()+.5,position.x,position.z,false);
            if((Math.hypot(position.x-target.getX()-.5,position.z-target.getZ()-.5)<=.2 || progress==TravelIntent.Progress.PASSED)
                && Math.abs(position.y-target.getY())<.6) {
                visits.merge(target,1,Integer::sum);target=null;
                // A finite random walking burst keeps its direction, subject to fresh landing checks.
                if(mode.equals("random_walk")&&--randomRemaining>0) {
                    from=client.player.getBlockPos();var next=neighbor(new MinecraftGrowWorld(client),from,
                        (int)Math.round(-Math.sin(Math.toRadians(client.player.getYaw()))),(int)Math.round(Math.cos(Math.toRadians(client.player.getYaw()))));
                    if(next!=null)target=next;
                }
            }
        }
        if(scanning){scan(client,now);return;}
        // Local task steps (jump/random exploration) finish before gaze-following takes ownership.
        // Flat-ground following itself has no cardinal/diagonal waypoint or block-center aim.
        if(target==null && alignmentEnabled && followAttributedCells(client,now))return;
        if(target==null&&client.player.isOnGround()) {
            var attention=observer.attention();
            if(attention==null){bus.clearIntent(MotorSource.AUTONOMOUS);return;}
            from=client.player.getBlockPos();var terrain=new MinecraftGrowWorld(client);
            int dx=(int)Math.round(-Math.sin(Math.toRadians(client.player.getYaw()))),dz=(int)Math.round(Math.cos(Math.toRadians(client.player.getYaw())));
            var forward=neighbor(terrain,from,dx,dz);
            double activation=activation();
            boolean turn=ExplorationPolicy.shouldScan(observer.goalOff(),previousOff,attention.stalledSeconds(),forward!=null,null)
                || activation<ExplorationPolicy.MIN_ACTIVATION;
            previousOff=observer.goalOff();
            if(turn){beginScan(client);scan(client,now);return;}
            target=forward;mode="following";phase=mode;reason="continue_current_concept_direction";publish.accept(status());
        }
        if(target==null){bus.clearIntent(MotorSource.AUTONOMOUS);return;}
        // An active applicable motor step is the immediate instruction. Never interrupt it to scan.
        var terrain=new MinecraftGrowWorld(client);
        if(!standable(terrain,target)){target=null;randomRemaining=0;bus.clearIntent(MotorSource.AUTONOMOUS);return;}
        driveStep(client, target, now);
    }
    private void driveStep(MinecraftClient client, BlockPos feet, long now) {
        var point=Vec3d.ofBottomCenter(feet);
        var aim=NativeLookController.aimAt(client,new Vec3d(point.x,client.player.getEyeY(),point.z));
        boolean aligned=Math.abs(aim.yawError())<=15;
        bus.submit(MotorSource.AUTONOMOUS,new MotorSnapshot(aligned,false,false,false,
            aligned&&feet.getY()>client.player.getY()+.2&&client.player.isOnGround(),false,false,false,false,
            -1,aim.mouseDx(),aim.mouseDy()),now);
    }
    private void tickLocalRoute(MinecraftClient client, long now) {
        var waypoint = localRoute.waypoint(client, localTreeTarget, now);
        phase = localRoute.phase();
        var result = localRoute.result();
        reason = result == null ? phase : result.reason();
        if (waypoint != null) {
            driveStep(client, waypoint, now);
        } else if (phase.equals("at_local_stance") || phase.equals("no_local_route")) {
            var aim = NativeLookController.aimAt(client, Vec3d.ofCenter(localTreeTarget));
            bus.submit(MotorSource.AUTONOMOUS, MotorSnapshot.NEUTRAL.withMouseDelta(aim.mouseDx(), aim.mouseDy()), now);
        } else {
            bus.clearIntent(MotorSource.AUTONOMOUS);
        }
    }
    private double activation() {
        if (observer.hasTreeSearchTarget()) return 1;
        var values=observer.snapshot().getAsJsonObject("values");
        return values!=null&&values.has(goal.id())?values.get(goal.id()).getAsDouble():0;
    }
    private boolean followAttributedCells(MinecraftClient client,long now) {
        var aim=observer.aim();
        if(aim==null || !aim.owner().isEmpty() || !aim.alignment().available() || !client.player.isOnGround())return false;
        // Far-away CLOSE can increase by less than the old per-sample progress threshold.
        // A current supported bearing plus real body motion is sufficient to keep following.
        if(now-progressAt>3_000_000_000L)return false;
        var terrain=new MinecraftGrowWorld(client);
        var position=client.player.getEntityPos();
        if(!safeFlatCorridor(terrain,position,aim.yaw(),client.player.getWidth(),client.player.getHeight(),.7))return false;
        var look=NativeLookController.aimAt(client,aim.point());
        boolean forward=Math.abs(look.yawError())<=15;
        mode="cell_aligned";phase=mode;reason="follow_attended_cell_bearing";
        bus.submit(MotorSource.AUTONOMOUS,new MotorSnapshot(forward,false,false,false,false,false,false,false,false,
            -1,Math.abs(look.yawError())<=com.wavy.andynative.conceptcore.AlignmentPolicy.DEADBAND_DEGREES?0:look.mouseDx(),
            Math.abs(look.pitchError())<=com.wavy.andynative.conceptcore.AlignmentPolicy.DEADBAND_DEGREES?0:look.mouseDy()),now);
        return true;
    }
    /** Conservative swept body footprint: supported dry floor, full headroom, no unknown cells. */
    static boolean safeFlatCorridor(ConceptWorld world,Vec3d feet,double yaw,double width,double height,double distance) {
        double dx=-Math.sin(Math.toRadians(yaw)),dz=Math.cos(Math.toRadians(yaw)),half=width/2+.01;
        int floorY=(int)Math.floor(feet.y+.001),topY=(int)Math.floor(feet.y+height-.001);
        for(double step=0;step<=distance+.001;step+=.1) {
            double x=feet.x+dx*step,z=feet.z+dz*step;
            for(int bx=(int)Math.floor(x-half);bx<=(int)Math.floor(x+half);bx++)
                for(int bz=(int)Math.floor(z-half);bz<=(int)Math.floor(z+half);bz++) {
                    var support=new BlockPos(bx,floorY-1,bz);
                    if(!world.known(support)||!world.support(support)||!world.dry(support))return false;
                    for(int by=floorY;by<=topY;by++) {
                        var cell=new BlockPos(bx,by,bz);
                        if(!world.known(cell)||!world.passable(cell)||!world.dry(cell))return false;
                    }
                }
        }
        return true;
    }
    private void beginScan(MinecraftClient client) {
        scanning=true;scanIndex=0;scanStartYaw=client.player.getYaw();scanOrigin=client.player.getEntityPos();
        from=client.player.getBlockPos();baselineOff=observer.goalOff();scanRevision=observer.revision();
        samples.clear();directions=new JsonArray();phase="scanning";reason="OFF_threshold_or_stall_no_immediate_instruction";publish.accept(status());
    }
    private void scan(MinecraftClient client,long now) {
        if(client.player.getEntityPos().squaredDistanceTo(scanOrigin)>.09) {
            scanning=false;phase="observing";reason="body_displaced_during_scan";bus.clearIntent(MotorSource.AUTONOMOUS);return;
        }
        float yaw=scanStartYaw+scanIndex*45;
        turn(client,yaw,now);
        var pose=observer.pose();
        if(!alignedSample(pose,new Vec3d(scanOrigin.x,client.player.getEyeY(),scanOrigin.z),yaw,observer.revision(),scanRevision))return;
        var attention=observer.attention();if(attention==null)return;
        int dx=(int)Math.round(-Math.sin(Math.toRadians(yaw))),dz=(int)Math.round(Math.cos(Math.toRadians(yaw)));
        var feet=observer.snapshot().get("coverage").getAsDouble()>=goal.minimumCoverage()?neighbor(new MinecraftGrowWorld(client),from,dx,dz):null;
        var d=new Direction(feet,yaw,observer.goalOff(),attention.close(),feet==null?Integer.MAX_VALUE:visits.getOrDefault(feet,0),
            Math.abs(NativeLookController.shortestYawError(yaw,scanStartYaw)),activation());
        samples.add(d);scanRevision=observer.revision();
        var row=new JsonObject();row.addProperty("yaw",yaw);row.addProperty("OFF",d.off());row.addProperty("CLOSE",d.close());
        row.addProperty("activation",d.activation());row.addProperty("traversable",feet!=null);row.addProperty("visits",d.visits());
        row.addProperty("observation_revision",scanRevision);row.addProperty("hypothetical",false);directions.add(row);
        if(++scanIndex<8){publish.accept(status());return;}
        scanning=false;
        var decision=choose(baselineOff,null,samples,random);
        if(decision.mode()==ExplorationPolicy.Mode.BLOCKED){finish("failed","NO_SAFE_EXPLORATION_DIRECTION");return;}
        var selected=samples.get(decision.direction().id());target=selected.feet();
        mode=decision.mode()==ExplorationPolicy.Mode.FOLLOW?"following":"random_walk";phase=mode;reason=decision.reason();
        randomRemaining=decision.mode()==ExplorationPolicy.Mode.RANDOM?1+random.nextInt(3):0;
        previousOff=selected.off();progressAt=now;publish.accept(status());
    }
    static boolean alignedSample(ViewPose sample,Vec3d eye,float yaw,long revision,long previousRevision) {
        return sample!=null&&revision>previousRevision&&sample.eye().squaredDistanceTo(eye)<.09
            &&Math.abs(NativeLookController.shortestYawError(yaw,sample.yaw()))<=5&&Math.abs(sample.pitch())<=5;
    }
    static ExplorationPolicy.Decision choose(double baseline,ExplorationPolicy.Instruction instruction,List<Direction> options,Random random) {
        var values=new ArrayList<ExplorationPolicy.Direction>();
        for(int i=0;i<options.size();i++){var d=options.get(i);values.add(new ExplorationPolicy.Direction(i,d.off(),d.activation(),d.feet()!=null,d.visits(),d.turn()));}
        return ExplorationPolicy.decide(baseline,instruction,values,true,random);
    }
    private void turn(MinecraftClient client,float yaw,long now) {
        double error=NativeLookController.shortestYawError(yaw,client.player.getYaw());
        bus.submit(MotorSource.AUTONOMOUS,MotorSnapshot.NEUTRAL.withMouseDelta(
            NativeLookController.yawCounts(client,error),NativeLookController.pitchCounts(client,-client.player.getPitch())),now);
    }
    static BlockPos neighbor(ConceptWorld world,BlockPos from,int dx,int dz) {
        for(int dy:new int[]{0,1,-1}) {
            var p=from.add(dx,dy,dz);
            if(!standable(world,p))continue;
            if(dy>0 && (!world.known(from.up(2))||!world.passable(from.up(2))))continue;
            if(dy<0 && (!world.known(p.up(2))||!world.passable(p.up(2))))continue;
            if(dx!=0&&dz!=0 && (!standable(world,from.add(dx,dy,0))||!standable(world,from.add(0,dy,dz))))continue;
            return p;
        }
        return null;
    }
    private static boolean standable(ConceptWorld world,BlockPos feet) {
        return world.known(feet.down())&&world.known(feet)&&world.known(feet.up())&&world.support(feet.down())
            &&world.passable(feet)&&world.passable(feet.up())&&world.dry(feet.down())&&world.dry(feet)&&world.dry(feet.up());
    }
    private void finish(String next,String why) {
        state=next;phase=next;reason=why;scanning=false;target=null;bus.clearIntent(MotorSource.AUTONOMOUS);publish.accept(status());
        localRoute = null;
        localTreeTarget = null;
        observer.learnedArrivalActive(false);observer.goal(null);
    }
    public JsonObject status() {
        var out=new JsonObject();out.addProperty("task",taskName);out.addProperty("request_id",id);
        out.addProperty("state",state);out.addProperty("phase",phase);out.addProperty("reason",reason);
        out.addProperty("planner", useLocalTraversal ? LocalTraversalPlanner.ID
            : alignmentEnabled ? "cell_attribution_alignment" : "off_scan_follow_random");
        if (localTreeTarget != null) out.add("local_tree_target", ConceptPlan.coord(localTreeTarget));
        if (localRoute != null && localRoute.result() != null) {
            var result = localRoute.result();
            out.addProperty("local_route_steps", Math.max(0, result.steps().size() - 1));
            out.addProperty("local_route_expanded", result.expanded());
        }
        out.addProperty("alignment_enabled",alignmentEnabled);
        out.addProperty("off_threshold",ExplorationPolicy.OFF_TRIGGER);out.addProperty("minimum_off_drop",ExplorationPolicy.MIN_OFF_DROP);
        out.addProperty("scan_baseline_off",baselineOff);out.addProperty("scan_samples",samples.size());out.addProperty("exploration_seed",id.hashCode());
        out.addProperty("immediate_instruction",target==null?"":target.getY()>from.getY()?"GOINGUP":"RUN");
        out.addProperty("diffusers",0);out.addProperty("signal_delay_ticks",0);
        if(goal!=null){out.addProperty("goal_concept",goal.id());out.addProperty("completion_threshold",observer.arrivalThreshold(goal));}
        if(target!=null)out.add("target",com.wavy.andynative.conceptpath.ConceptPlan.coord(target));
        out.add("direction_assessments",directions.deepCopy());out.add("embodied_concepts",observer.snapshot());return out;
    }
}
