package com.wavy.andynative.task;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorIntentBus;
import com.wavy.andynative.planner.PlannerPort;
import net.minecraft.client.MinecraftClient;
import net.minecraft.entity.ItemEntity;

/** One short live-item pursuit after Concept arrival. The caller checks inventory first every tick. */
final class PickupArrivalRecovery {
    private final LocalItemPickup pursuit = new LocalItemPickup();
    private boolean attempted, active;

    boolean tick(MinecraftClient client, ItemEntity item, PlannerPort planner, MotorIntentBus bus, long now) {
        return tick(planner.status(), false,
            () -> item != null && pursuit.tick(client,item,planner,bus,now),
            () -> bus.clearIntent(com.wavy.andynative.control.MotorSource.AUTONOMOUS));
    }
    boolean tick(JsonObject route, boolean inventoryGained, java.util.function.BooleanSupplier drive, Runnable stop) {
        if (inventoryGained) { stop.run(); reset(); return false; }
        if (!attempted && conceptArrived(route)) {
            attempted = active = true;
            pursuit.reset(); // Initial pursuit may have exhausted before the route brought us here.
        }
        if (!active) return false;
        if (!drive.getAsBoolean()) {
            active = false;
            return false;
        }
        return true;
    }
    static boolean conceptArrived(JsonObject status) {
        return status.has("implementation") && "concept_grow".equals(status.get("implementation").getAsString())
            && status.has("state") && "succeeded".equals(status.get("state").getAsString());
    }
    void reset() { attempted = active = false; pursuit.reset(); }
    void pause(long elapsed) { pursuit.pause(elapsed); }
}
