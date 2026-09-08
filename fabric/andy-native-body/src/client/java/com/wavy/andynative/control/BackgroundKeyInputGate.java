package com.wavy.andynative.control;

/** Pure policy for Minecraft's held world-input cursor-lock gate. */
public final class BackgroundKeyInputGate {
    private BackgroundKeyInputGate() {
    }

    public static boolean effectiveCursorLocked(boolean physicalCursorLocked, boolean bodyWorldInputHeld) {
        return physicalCursorLocked || bodyWorldInputHeld;
    }
}
