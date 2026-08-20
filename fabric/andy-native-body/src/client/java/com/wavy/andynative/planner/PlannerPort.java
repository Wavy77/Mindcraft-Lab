package com.wavy.andynative.planner;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.Vec3d;

public interface PlannerPort {
    void goTo(Vec3d goal);

    void cancel(String reason);

    void tick(MinecraftClient client, MotorIntentBus bus, long nowNanos);

    JsonObject status();
}
