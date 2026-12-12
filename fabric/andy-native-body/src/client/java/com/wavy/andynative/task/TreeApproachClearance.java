package com.wavy.andynative.task;
import com.wavy.andynative.control.*;
import com.wavy.andynative.motor.SideMiningMotor;
import net.minecraft.client.MinecraftClient;
import net.minecraft.registry.tag.BlockTags;
import net.minecraft.block.Blocks;
import net.minecraft.util.hit.*;
import net.minecraft.util.math.*;
/** Bounded tree-only tunneling adapter: one observed leaf/vine in the forward body corridor. */
public final class TreeApproachClearance {
    private BlockPos target;private SideMiningMotor motor;private long started;
    private final java.util.Map<BlockPos,Long> retryAt=new java.util.HashMap<>();
    public boolean active(){return target!=null;}
    public boolean begin(MinecraftClient c,long now){
        if(c.player==null||c.world==null||!c.player.isOnGround())return false;
        var selected=forwardBlockade(c.player.getBoundingBox(),c.player.getYaw(),
            p->c.world.isChunkLoaded(p)&&clearable(c.world.getBlockState(p))&&now>=retryAt.getOrDefault(p,0L),
            p->NativeTargeting.findVisibleAimPointFromCurrentEye(c,p,Vec3d.ofCenter(p),null).isPresent());
        if(selected.isEmpty())return false;
        target=selected.get();motor=new SideMiningMotor();started=now;return true;
    }
    static java.util.Optional<BlockPos> forwardBlockade(Box playerBody,float yawDegrees,
        java.util.function.Predicate<BlockPos> clearable,java.util.function.Predicate<BlockPos> visible) {
        double yaw=Math.toRadians(yawDegrees);var forward=new Vec3d(-Math.sin(yaw)*.85,0,Math.cos(yaw)*.85);
        var body=playerBody.stretch(forward).expand(.05);
        // Do not include the support block below the player's actual feet.
        var a=BlockPos.ofFloored(body.minX,playerBody.minY,body.minZ);var b=BlockPos.ofFloored(body.maxX,playerBody.maxY-.01,body.maxZ);
        for(var p:BlockPos.iterate(a,b))if(clearable.test(p)&&visible.test(p))return java.util.Optional.of(p.toImmutable());
        return java.util.Optional.empty();
    }
    public boolean tick(MinecraftClient c,MotorIntentBus bus,long now){
        if(target==null)return false;
        if(c.player==null||c.world==null||!c.world.isChunkLoaded(target)||!clearable(c.world.getBlockState(target))){
            cancel(bus);return false;
        }
        if(now-started>3_000_000_000L){retryAt.put(target,now+3_000_000_000L);cancel(bus);return false;}
        var point=NativeTargeting.findVisibleAimPointFromCurrentEye(c,target,Vec3d.ofCenter(target),null);
        if(point.isEmpty()){retryAt.put(target,now+3_000_000_000L);cancel(bus);return false;}
        var aim=NativeLookController.aimAt(c,point.get());
        boolean hit=c.crosshairTarget instanceof BlockHitResult h&&h.getType()==HitResult.Type.BLOCK&&h.getBlockPos().equals(target);
        // No attack is retained when the actual ray leaves the selected obstruction.
        if(!hit){motor.release();motor=new SideMiningMotor();}
        var d=motor.tick(new SideMiningMotor.Observation(hit&&aim.aligned(3),false,HotbarMiningTool.best(c,c.world.getBlockState(target)),aim.mouseDx(),aim.mouseDy()));
        bus.submit(MotorSource.AUTONOMOUS,new MotorSnapshot(false,false,false,false,false,false,false,d.attack(),false,d.hotbarSlot(),d.mouseDx(),d.mouseDy()),now);
        return true;
    }
    static boolean clearable(net.minecraft.block.BlockState s){return s.isIn(BlockTags.LEAVES)||s.isOf(Blocks.VINE);}
    public void pause(long elapsed){started+=elapsed;retryAt.replaceAll((p,at)->at+elapsed);}
    public void reset(MotorIntentBus bus){cancel(bus);retryAt.clear();}
    public void cancel(MotorIntentBus bus){if(motor!=null)motor.release();target=null;motor=null;bus.clearIntent(MotorSource.AUTONOMOUS);}
}
