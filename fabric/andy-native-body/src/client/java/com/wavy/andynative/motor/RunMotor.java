package com.wavy.andynative.motor;

import com.wavy.andynative.control.MotorSnapshot;

/** World-blind muscle: hold forward, sprint and jump until released. */
public final class RunMotor {
    private static final MotorSnapshot HELD = new MotorSnapshot(
        true, false, false, false, true, true, false, false, false, -1, 0, 0);
    private boolean released;

    public MotorSnapshot tick() { return released ? MotorSnapshot.NEUTRAL : HELD; }
    public MotorSnapshot release() { released = true; return MotorSnapshot.NEUTRAL; }
}
