package com.wavy.andynative.task;

import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.motor.RunMotor;
import java.util.function.BooleanSupplier;

/** Adapts the world-blind Run motor to the same held signal used by the other BODY motors. */
public final class NativeRunTask {
    private RunMotor motor;
    private BooleanSupplier held;

    public void startWhile(BooleanSupplier signal) {
        motor = new RunMotor();
        held = signal;
    }

    public boolean isRunningWhileSignal() {
        return motor != null;
    }

    public void tick(MotorIntentBus bus, long nowNanos) {
        if (motor == null) return;
        if (held.getAsBoolean()) bus.submit(MotorSource.AUTONOMOUS, motor.tick(), nowNanos);
        else cancel(bus);
    }

    public void cancel(MotorIntentBus bus) {
        if (motor == null) return;
        motor.release();
        motor = null;
        held = null;
        bus.clearIntent(MotorSource.AUTONOMOUS);
    }
}
