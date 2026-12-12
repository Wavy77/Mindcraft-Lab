package com.wavy.andynative.control;

import com.google.gson.JsonObject;

public record MotorSnapshot(
    boolean forward,
    boolean backward,
    boolean left,
    boolean right,
    boolean jump,
    boolean sprint,
    boolean sneak,
    boolean attack,
    boolean use,
    int hotbarSlot,
    double mouseDx,
    double mouseDy
) {
    public static final MotorSnapshot NEUTRAL = new MotorSnapshot(
        false, false, false, false, false, false, false, false, false, -1, 0.0, 0.0
    );

    public MotorSnapshot withoutMouseDelta() {
        return new MotorSnapshot(
            forward, backward, left, right, jump, sprint, sneak, attack, use, hotbarSlot, 0.0, 0.0
        );
    }

    public MotorSnapshot withMouseDelta(double dx, double dy) {
        return new MotorSnapshot(
            forward, backward, left, right, jump, sprint, sneak, attack, use, hotbarSlot,
            mouseDx + dx, mouseDy + dy
        );
    }

    /** Manual direction and aim take priority in the channels they actively use. */
    public MotorSnapshot withPanelInput(MotorSnapshot panel) {
        boolean longitudinal = forward || backward;
        boolean lateral = left || right;
        boolean interacting = attack || use;
        boolean looking = mouseDx != 0 || mouseDy != 0;
        return new MotorSnapshot(
            longitudinal ? forward : panel.forward, longitudinal ? backward : panel.backward,
            lateral ? left : panel.left, lateral ? right : panel.right,
            jump || panel.jump, sprint || panel.sprint, sneak || panel.sneak,
            interacting ? attack : panel.attack, interacting ? use : panel.use,
            hotbarSlot >= 0 ? hotbarSlot : panel.hotbarSlot,
            looking ? mouseDx : panel.mouseDx, looking ? mouseDy : panel.mouseDy
        );
    }

    public MotorSnapshot extraKeysOver(MotorSnapshot physical) {
        return new MotorSnapshot(
            forward && !physical.forward, backward && !physical.backward, left && !physical.left, right && !physical.right,
            jump && !physical.jump, sprint && !physical.sprint, sneak && !physical.sneak,
            attack && !physical.attack, use && !physical.use, -1, 0, 0
        );
    }

    public JsonObject toJson() {
        JsonObject object = new JsonObject();
        object.addProperty("forward", forward);
        object.addProperty("backward", backward);
        object.addProperty("left", left);
        object.addProperty("right", right);
        object.addProperty("jump", jump);
        object.addProperty("sprint", sprint);
        object.addProperty("sneak", sneak);
        object.addProperty("attack", attack);
        object.addProperty("use", use);
        object.addProperty("hotbar_slot", hotbarSlot);
        object.addProperty("mouse_dx", mouseDx);
        object.addProperty("mouse_dy", mouseDy);
        return object;
    }

    public static MotorSnapshot fromJson(JsonObject object) {
        if (object == null) {
            return NEUTRAL;
        }
        return new MotorSnapshot(
            bool(object, "forward"),
            bool(object, "backward"),
            bool(object, "left"),
            bool(object, "right"),
            bool(object, "jump"),
            bool(object, "sprint"),
            bool(object, "sneak"),
            bool(object, "attack"),
            bool(object, "use"),
            integer(object, "hotbar_slot", -1),
            decimal(object, "mouse_dx"),
            decimal(object, "mouse_dy")
        );
    }

    private static boolean bool(JsonObject object, String key) {
        return object.has(key) && object.get(key).getAsBoolean();
    }

    private static int integer(JsonObject object, String key, int fallback) {
        return object.has(key) ? object.get(key).getAsInt() : fallback;
    }

    private static double decimal(JsonObject object, String key) {
        return object.has(key) ? object.get(key).getAsDouble() : 0.0;
    }
}
