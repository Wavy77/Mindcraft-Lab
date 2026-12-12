package com.wavy.andynative.motor;

import net.minecraft.util.math.BlockPos;

/** Input-only backward bridge muscle. The adapter owns blocks, inventory and completion evidence. */
public final class BridgeFunction {
    public static final double PLACEMENT_COST = .5;
    public static final double PITCH = 80;
    private BridgeFunction() {}
    public record Bound(BlockPos from, BlockPos to, int length, double yaw) {
        public double cost() { return .15 * length + PLACEMENT_COST * length; }
        public Execution begin() { return new Execution(); }
    }
    public static Bound bridge(BlockPos from, BlockPos to) {
        int dx=to.getX()-from.getX(), dz=to.getZ()-from.getZ();
        if (from.getY()!=to.getY() || (dx==0)==(dz==0))
            throw new IllegalArgumentException("bridge requires a nonzero level cardinal segment");
        int length=Math.abs(dx)+Math.abs(dz);
        if (length>32) throw new IllegalArgumentException("bridge V1 is limited to 32 blocks");
        // Looking opposite the travel vector makes S move toward the endpoint.
        return new Bound(from.toImmutable(),to.toImmutable(),length,Math.toDegrees(Math.atan2(dx,-dz)));
    }
    public record Observation(boolean headingReady, boolean completed, int slot, double mouseDx, double mouseDy) {}
    public record Decision(boolean backward, boolean sneak, boolean use, boolean completed,
                           int slot, double mouseDx, double mouseDy) {}
    public static final class Execution {
        private boolean stopped;
        public Decision tick(Observation o) {
            if (o.completed()) stopped=true;
            return stopped ? new Decision(false,false,false,o.completed(),-1,0,0)
                : new Decision(o.headingReady(),true,true,false,o.slot(),o.mouseDx(),o.mouseDy());
        }
        public void cancel() { stopped=true; }
    }
}
