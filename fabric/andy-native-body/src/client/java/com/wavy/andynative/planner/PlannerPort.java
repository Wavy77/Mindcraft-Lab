package com.wavy.andynative.planner;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.control.MotorSource;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.Vec3d;

public interface PlannerPort {
    record RouteProbe(boolean reachable, int routeNodes, int expanded, double cost, String reason) {
    }

    default void goTo(Vec3d goal) {
        goTo(goal, MotorSource.AUTONOMOUS);
    }

    default void goTo(Vec3d goal, MotorSource source) {
        goTo(goal, source, 0.65);
    }

    void goTo(Vec3d goal, MotorSource source, double arrivalRadius);

    void cancel(String reason);

    default void cancel(MinecraftClient client, String reason) {
        cancel(reason);
    }

    void tick(MinecraftClient client, MotorIntentBus bus, long nowNanos);

    RouteProbe probe(MinecraftClient client, Vec3d goal);

    JsonObject status();
}
