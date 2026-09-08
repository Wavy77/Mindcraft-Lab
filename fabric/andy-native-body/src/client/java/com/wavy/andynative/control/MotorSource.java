package com.wavy.andynative.control;

import java.util.Locale;

public enum MotorSource {
    NEUTRAL(0),
    AUTONOMOUS(1),
    REPLAY(2),
    SAFETY(3),
    TELEOP(4);

    private final int priority;

    MotorSource(int priority) {
        this.priority = priority;
    }

    public int priority() {
        return priority;
    }

    public static MotorSource parse(String value) {
        if (value == null) {
            return AUTONOMOUS;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ignored) {
            return AUTONOMOUS;
        }
    }
}
