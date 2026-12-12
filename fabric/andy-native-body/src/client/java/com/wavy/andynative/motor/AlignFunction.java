package com.wavy.andynative.motor;

import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;

/** World-blind alignment muscle; the adapter supplies center bearing and body geometry. */
public final class AlignFunction {
    private AlignFunction() {}
    public static Execution align() { return new Execution(); }
    public static boolean centered(Box body, BlockPos column) { return IsAlignedFunction.contained(body, column, 0.08); }
    public record Observation(boolean centered, boolean moveTowardCenter, double mouseDx, double mouseDy) {}
    public record Decision(boolean forward, double mouseDx, double mouseDy, boolean completed) {}
    public static final class Execution {
        private boolean complete;
        public Decision tick(Observation o) {
            complete |= o.centered();
            return complete ? new Decision(false, 0, 0, true)
                : new Decision(o.moveTowardCenter(), o.mouseDx(), o.mouseDy(), false);
        }
    }
}
