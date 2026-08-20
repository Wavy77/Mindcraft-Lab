package com.wavy.andynative.planner;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.Vec3d;

public interface PlannerPort {
    default void goTo(Vec3d goal) {
        goTo(goal, MotorSource.AUTONOMOUS);
    }

    default void goTo(Vec3d goal, MotorSource source) {
        goTo(goal, source, 0.65);
    }

    void goTo(Vec3d goal, MotorSource source, double arrivalRadius);

    void cancel(String reason);

    void tick(MinecraftClient client, MotorIntentBus bus, long nowNanos);

    JsonObject status();
}
