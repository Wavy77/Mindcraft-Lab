package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.*;
import com.wavy.andynative.motor.BridgeFunction;
import com.wavy.andynative.planner.*;
import java.util.HashSet;
import java.util.Set;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.Vec3d;

/** Terrain/inventory adapter for the held sneak + S + use bridge muscle. No path search. */
public final class NativeBridgeTask {
    private final ScaffoldMaterialService materials;
    private final NativeInventoryAutomation inventory;
    private final RouteEquipment equipment;
    private BridgeFunction.Bound bound;
    private BridgeFunction.Execution motor;
    private MotorSource source;
    private Set<BlockPos> allowed=Set.of();
    private final Set<BlockPos> observed=new HashSet<>();
    private String state="idle", reason="", item="";
    private long lastProgressAt;
    private Vec3d lastPosition;
    private boolean centered;
    private BlockPos itemSupport;
    private String published="";
    public NativeBridgeTask(ScaffoldMaterialService materials, NativeInventoryAutomation inventory) {
        this.materials=materials; this.inventory=inventory; equipment=new RouteEquipment(materials,inventory);
    }
    public void start(BlockPos from,BlockPos to,Set<BlockPos> supports,MotorSource source) {
        bound=BridgeFunction.bridge(from,to); motor=bound.begin(); this.source=source;
        allowed=Set.copyOf(supports); observed.clear(); item=""; itemSupport=null; centered=false;
        lastProgressAt=0; lastPosition=null; state="running"; reason="aligning_bridge_takeoff";
    }
    public void start(MinecraftClient client,BlockPos to,MotorSource source) {
        if(client.player==null || client.world==null) throw new IllegalStateException("BODY_NOT_IN_WORLD");
        BlockPos from=client.player.getBlockPos();
        var b=BridgeFunction.bridge(from,to); var supports=new HashSet<BlockPos>();
        int dx=Integer.signum(to.getX()-from.getX()),dz=Integer.signum(to.getZ()-from.getZ());
        for(int i=1;i<=b.length();i++) {
            var p=from.add(dx*i,-1,dz*i);
            if(!BlockSupportChecks.isSafeSolidSupport(client,p)) supports.add(p);
        }
        start(from,to,supports,source);
    }
    public void tick(MinecraftClient client,MotorIntentBus bus,long now) {
        if (!state.equals("running")) return;
        if (client.player==null || client.world==null) { stop(bus,"failed","BODY_NOT_IN_WORLD"); return; }
        if (lastProgressAt==0) { lastProgressAt=now; lastPosition=client.player.getEntityPos(); }
        if (client.player.getEntityPos().squaredDistanceTo(lastPosition)>.0025) {
            lastPosition=client.player.getEntityPos(); lastProgressAt=now;
        }
        for (BlockPos p:allowed) if (!observed.contains(p) && BlockSupportChecks.isSafeSolidSupport(client,p)) {
            observed.add(p); materials.placed(); lastProgressAt=now;
        }
        if (now-lastProgressAt>8_000_000_000L) { stop(bus,"failed","BRIDGE_NO_PROGRESS"); return; }
        if (!centered) {
            var a=NativeColumnAlignment.observe(client,bound.from(),false,false);
            if (a.centered()) centered=true;
            else {
                bus.submit(source,new MotorSnapshot(a.moveTowardCenter(),false,false,false,false,false,true,
                    false,false,-1,a.aim().mouseDx(),a.aim().mouseDy()),now); return;
            }
        }
        int dx=Integer.signum(bound.to().getX()-bound.from().getX());
        int dz=Integer.signum(bound.to().getZ()-bound.from().getZ());
        double progress=(client.player.getX()-bound.from().getX()-.5)*dx
            +(client.player.getZ()-bound.from().getZ()-.5)*dz;
        double lateral=dx==0 ? Math.abs(client.player.getX()-bound.from().getX()-.5)
            : Math.abs(client.player.getZ()-bound.from().getZ()-.5);
        if (Math.abs(client.player.getY()-bound.from().getY())>.2 || lateral>.3 || !client.player.isOnGround()) {
            stop(bus,"failed","BRIDGE_LEFT_SUPPORTED_LANE"); return;
        }
        boolean complete=progress>=bound.length()-.2 && progress<=bound.length()+.25
            && BlockSupportChecks.isSafeSolidSupport(client,bound.to().down());
        if (complete) { motor.tick(new BridgeFunction.Observation(false,true,-1,0,0));
            stop(bus,"succeeded","bridge_supported_endpoint_reached"); return; }
        int step=nextStep(progress,bound.length());
        BlockPos destination=bound.from().add(dx*step,0,dz*step), support=destination.down();
        if (!client.world.isChunkLoaded(destination) || !client.world.getBlockState(destination).getCollisionShape(client.world,destination).isEmpty()
            || !client.world.getBlockState(destination.up()).getCollisionShape(client.world,destination.up()).isEmpty()
            || !client.world.getFluidState(destination).isEmpty() || !client.world.getFluidState(destination.up()).isEmpty()) {
            stop(bus,"failed","BRIDGE_CORRIDOR_CHANGED"); return;
        }
        boolean exists=BlockSupportChecks.isSafeSolidSupport(client,support);
        int slot=-1;
        if (!exists) {
            if (!allowed.contains(support) || !client.world.getBlockState(support).isReplaceable()) {
                stop(bus,"failed","BRIDGE_SUPPORT_NOT_ALLOWED"); return;
            }
            if (!support.equals(itemSupport)) { item=equipment.placementItem(client,support); itemSupport=support; }
            if (item.isEmpty()) { stop(bus,"failed","BRIDGE_MATERIAL_UNAVAILABLE"); return; }
            var ready=equipment.equip(client,item);
            if (ready==NativeInventoryAutomation.Outcome.FAILED) { stop(bus,"failed","BRIDGE_EQUIPMENT_FAILED"); return; }
            if (ready==NativeInventoryAutomation.Outcome.WAITING) {
                bus.submit(source,new MotorSnapshot(false,false,false,false,false,false,true,false,false,-1,0,0),now); return;
            }
            slot=inventory.readyHotbarSlot();
        }
        double yawError=NativeLookController.shortestYawError(bound.yaw(),client.player.getYaw());
        double pitchError=BridgeFunction.PITCH-client.player.getPitch();
        boolean ready=Math.abs(yawError)<2.5 && Math.abs(pitchError)<2.5
            && client.player.getPose()==net.minecraft.entity.EntityPose.CROUCHING;
        var decision=motor.tick(new BridgeFunction.Observation(ready,false,slot,
            NativeLookController.yawCounts(client,yawError),NativeLookController.pitchCounts(client,pitchError)));
        boolean validRay=client.crosshairTarget instanceof BlockHitResult hit && placementRayMatches(hit,support,dx,dz);
        reason=exists ? "backing_over_support" : "backward_bridge_held_controls";
        bus.submit(source,new MotorSnapshot(false,decision.backward(),false,false,false,false,decision.sneak(),false,
            decision.use() && ready && !exists && validRay,decision.slot(),decision.mouseDx(),decision.mouseDy()),now);
    }
    static int nextStep(double progress,int length) {
        return Math.min(length,Math.max(1,(int)Math.floor(progress)+1));
    }
    static boolean placementRayMatches(BlockHitResult hit,BlockPos support,int dx,int dz) {
        BlockPos clicked=support.add(-dx,0,-dz);
        Direction face=dx>0 ? Direction.EAST : dx<0 ? Direction.WEST : dz>0 ? Direction.SOUTH : Direction.NORTH;
        return hit.getType()==HitResult.Type.BLOCK && hit.getBlockPos().equals(clicked) && hit.getSide()==face;
    }
    private void stop(MotorIntentBus bus,String state,String reason) {
        this.state=state; this.reason=reason; if(motor!=null) motor.cancel(); inventory.reset(); bus.clearIntent(source);
    }
    public void cancel(MotorIntentBus bus,String why) { if(state.equals("running")) stop(bus,"cancelled",why); }
    public void pauseForSafety(long elapsed) { if(lastProgressAt>0) lastProgressAt+=elapsed; }
    public boolean consumeStatusChanged() {
        String next=state+":"+reason+":"+observed.size();
        if(next.equals(published)) return false; published=next; return true;
    }
    public JsonObject status() {
        var j=new JsonObject(); j.addProperty("task","bridge"); j.addProperty("schema","native_task_status_v1");
        j.addProperty("state",state); j.addProperty("reason",reason); j.addProperty("placed_blocks",observed.size());
        if(bound!=null) { j.addProperty("length",bound.length()); j.addProperty("cost",.15*bound.length()+.5*allowed.size()); }
        return j;
    }
}
