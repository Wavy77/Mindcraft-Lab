package com.wavy.andynative.conceptgrow;

import com.google.gson.*;
import com.wavy.andynative.control.*;
import com.wavy.andynative.planner.PlannerPort;
import java.util.*;
import java.util.function.Consumer;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.*;

/** Explore using current-heading OFF. Only the actual feet can satisfy the excavation goal. */
public final class DigWorksiteNavigation {
    private final MotorIntentBus bus;private final EmbodiedConceptObserver observer;private final Consumer<JsonObject> publish;
    private String state="idle",phase="idle",reason="",requestId="";private Object world;
    private long started,scanRevision,lastPublish,walkStarted;private int scanIndex;private float baseYaw;
    private Vec3d walkStart;private ObservedTerrainConcepts.Cell completed;
    private PlannerPort localPlanner;
    private final Set<BlockPos> triedWorksites = new HashSet<>();
    public DigWorksiteNavigation(MotorIntentBus bus,EmbodiedConceptObserver observer,Consumer<JsonObject> publish){this.bus=bus;this.observer=observer;this.publish=publish;}
    public boolean active(){return state.equals("running");}
    public void start(MinecraftClient client, String id, long now, PlannerPort localPlanner) {
        cancel("replaced");
        this.localPlanner = localPlanner;
        triedWorksites.clear();
        requestId=id;world=client.world;started=lastPublish=now;state="running";phase="observe_context";reason="observe_actual_heading";
        baseYaw=client.player.getYaw();scanIndex=0;completed=null;scanRevision=observer.observationRevision();
        observer.goal(null);observer.worksiteGoal(true);publish.accept(status());
    }
    public void pauseForSafety(long elapsed){if(active()){started+=elapsed;lastPublish+=elapsed;walkStarted+=elapsed;bus.clearIntent(MotorSource.AUTONOMOUS);}}
    public void cancel(String reason){if(active())finish("cancelled",reason);observer.worksiteGoal(false);}
    public void tick(MinecraftClient client,long now) {
        if(!active())return;
        if(client.player==null||client.world!=world){finish("failed","BODY_WORLD_CHANGED");return;}
        if(now-started>60_000_000_000L){finish("failed","DIG_WORKSITE_NOT_OBSERVED");return;}
        long wall=System.currentTimeMillis();
        if(!observer.fresh(wall)){bus.clearIntent(MotorSource.AUTONOMOUS);return;}
        var feet=client.player.getEntityPos();
        var local=observer.terrainCells(wall).stream().filter(c->atFeet(c,feet)&&c.eligible())
            .max(Comparator.comparingDouble(ObservedTerrainConcepts.Cell::score)).orElse(null);
        var terrain=new MinecraftGrowWorld(client);
        if(local!=null&&client.player.isOnGround()&&!client.player.isTouchingWater()
            &&EmbodiedConceptNavigation.safeFlatCorridor(terrain,feet,client.player.getYaw(),client.player.getWidth(),client.player.getHeight(),0)) {
            completed=local;finish("succeeded","DIG_WORKSITE_GOAL_REACHED");return;
        }
        if (localPlanner != null && followObservedWorksite(feet, wall)) return;
        var heading=observer.worksiteHeading();
        if(phase.equals("walking")) {
            if(!heading.canExplore()||client.player.horizontalCollision
                ||!EmbodiedConceptNavigation.safeFlatCorridor(terrain,feet,client.player.getYaw(),client.player.getWidth(),client.player.getHeight(),.7)) {
                nextHeading(client,"turn_from_high_OFF_or_blocked_support");return;
            }
            // Reobserve sky/canopy context and support after each short movement, even without a full worksite.
            if(feet.squaredDistanceTo(walkStart)>=.75*.75||now-walkStarted>1_500_000_000L) {
                if(feet.squaredDistanceTo(walkStart)<.02*.02){nextHeading(client,"no_progress_on_observed_heading");return;}
                baseYaw=client.player.getYaw();scanIndex=0;phase="observe_context";reason="refresh_concepts_after_movement";
                scanRevision=observer.observationRevision();bus.clearIntent(MotorSource.AUTONOMOUS);return;
            }
            bus.submit(MotorSource.AUTONOMOUS,new MotorSnapshot(true,false,false,false,false,false,false,false,false,-1,NativeLookController.yawCounts(client,heading.steerDegrees()),
                NativeLookController.pitchCounts(client,55-client.player.getPitch())),now);
        } else {
            float yaw=baseYaw+scanIndex*45,pitch=phase.equals("observe_context")?0:55;
            var pose=observer.pose();turn(client,yaw,pitch,now);
            if(pose!=null&&observer.observationRevision()>scanRevision&&Math.abs(NativeLookController.shortestYawError(yaw,pose.yaw()))<=5
                &&Math.abs(pose.pitch()-pitch)<=5) {
                scanRevision=observer.observationRevision();
                if(phase.equals("observe_context"))phase="observe_ground";
                else if(heading.canExplore()
                    &&EmbodiedConceptNavigation.safeFlatCorridor(terrain,feet,yaw,client.player.getWidth(),client.player.getHeight(),.7)) {
                    phase="walking";reason="follow_low_OFF_actual_heading";walkStart=feet;walkStarted=now;
                } else {nextHeading(client,heading.off()>=.5?"turn_from_high_OFF":"observe_supported_heading");}
                publish.accept(status());
            }
        }
        if(now-lastPublish>500_000_000L){lastPublish=now;publish.accept(status());}
    }
    private boolean followObservedWorksite(Vec3d feet, long wall) {
        if (phase.equals("local_traversal")) {
            String travel = localPlanner.status().get("state").getAsString();
            if (travel.equals("planning") || travel.equals("running") || travel.equals("settling")) return true;
            // Check the actual ground again before choosing another foothold.
            phase = "observe_ground";
            scanRevision = observer.observationRevision();
            reason = "verify_or_reobserve_worksite";
            return true;
        }
        var next = observer.terrainCells(wall).stream().filter(cell -> cell.eligible() && !atFeet(cell, feet)
            && !triedWorksites.contains(BlockPos.ofFloored(cell.feet())))
            .min(Comparator.comparingDouble(cell -> cell.feet().squaredDistanceTo(feet))).orElse(null);
        if (next == null) return false;
        triedWorksites.add(BlockPos.ofFloored(next.feet()));
        bus.clearIntent(MotorSource.AUTONOMOUS);
        localPlanner.goToGroundOnly(next.feet(), MotorSource.AUTONOMOUS, .25);
        phase = "local_traversal";
        reason = "travel_to_observed_worksite";
        publish.accept(status());
        return true;
    }
    static boolean atFeet(ObservedTerrainConcepts.Cell c,Vec3d feet){return c.block().getX()==(int)Math.floor(feet.x)&&c.block().getZ()==(int)Math.floor(feet.z)&&Math.abs(c.feet().y-feet.y)<.15;}
    private void nextHeading(MinecraftClient client,String why){
        var heading=observer.worksiteHeading();
        if(heading.needsTurn()){baseYaw=client.player.getYaw()+(float)heading.steerDegrees();scanIndex=0;phase="observe_ground";}
        else {scanIndex=(scanIndex+1)%8;phase=scanIndex%4==0?"observe_context":"observe_ground";}
        reason=why;scanRevision=observer.observationRevision();bus.clearIntent(MotorSource.AUTONOMOUS);}
    private void turn(MinecraftClient client,float yaw,float pitch,long now){bus.submit(MotorSource.AUTONOMOUS,MotorSnapshot.NEUTRAL.withMouseDelta(
        NativeLookController.yawCounts(client,NativeLookController.shortestYawError(yaw,client.player.getYaw())),
        NativeLookController.pitchCounts(client,pitch-client.player.getPitch())),now);}
    private void finish(String next,String why){state=next;phase=next;reason=why;if(localPlanner!=null)localPlanner.cancel(why);bus.clearIntent(MotorSource.AUTONOMOUS);publish.accept(status());if(!next.equals("succeeded"))observer.worksiteGoal(false);}
    public JsonObject status(){var out=new JsonObject();out.addProperty("task","dig_worksite");out.addProperty("request_id",requestId);
        out.addProperty("state",state);out.addProperty("phase",phase);out.addProperty("reason",reason);out.addProperty("planner",localPlanner==null?"actual_heading_OFF_exploration":com.wavy.andynative.planner.LocalTraversalPlanner.ID);
        out.add("heading",observer.worksiteHeading().json());out.addProperty("threshold",com.wavy.andynative.conceptcore.DigWorksitePolicy.THRESHOLD);
        out.addProperty("maximum_edge",com.wavy.andynative.conceptcore.DigWorksitePolicy.MAX_EDGE);
        if(completed!=null)out.add("completed_worksite",completed.json());return out;}
}
