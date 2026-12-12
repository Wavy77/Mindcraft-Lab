package com.wavy.andynative.perception;

import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Vec3d;

/** A viewpoint, independent of the real player and of route waypoints. */
public record ViewPose(Vec3d eye, float yaw, float pitch, double fov, double aspect, double eyeHeight, double bodyWidth, double bodyHeight) {
    public ViewPose(Vec3d eye,float yaw,float pitch,double fov,double aspect,double eyeHeight) {
        this(eye,yaw,pitch,fov,aspect,eyeHeight,.6,1.8);
    }
    public ViewPose {
        if(!Double.isFinite(eye.x+eye.y+eye.z+yaw+pitch+fov+aspect+eyeHeight+bodyWidth+bodyHeight) || aspect<=0 || eyeHeight<=0 || bodyWidth<=0 || bodyHeight<=0)
            throw new IllegalArgumentException("finite view pose required");
    }
    public ViewPose at(BlockPos feet,float heading,float elevation) {
        return new ViewPose(new Vec3d(feet.getX()+.5,feet.getY()+eyeHeight,feet.getZ()+.5),heading,elevation,fov,aspect,eyeHeight,bodyWidth,bodyHeight);
    }
    public ViewPose towards(BlockPos from,BlockPos to,BlockPos at) {
        double dx=to.getX()-from.getX(),dz=to.getZ()-from.getZ();
        float heading=dx==0 && dz==0 ? yaw : (float)Math.toDegrees(Math.atan2(-dx,dz));
        float elevation=dx==0 && dz==0 ? (to.getY()<from.getY() ? 90 : -90) : 0;
        return at(at,heading,elevation);
    }
}
