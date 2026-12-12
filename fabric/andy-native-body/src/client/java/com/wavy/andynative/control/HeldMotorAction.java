package com.wavy.andynative.control;

import java.util.Locale;

public enum HeldMotorAction {
    NONE("none"),
    DIG_DOWN("dig_down"),
    DIG_UP("dig_up"),
    DIG_SIDE("dig_side"),
    TOWER_UP("tower_up"),
    MINE_UP("mine_up"),
    ADAPTIVE_TOWER_UP("adaptive_tower_up"),
    RUN("run");

    private final String id;

    HeldMotorAction(String id) {
        this.id = id;
    }

    public String id() {
        return id;
    }

    public static HeldMotorAction parse(String value) {
        if (value == null || value.isBlank()) return DIG_DOWN;
        String normalized = value.trim().toLowerCase(Locale.ROOT).replace('-', '_');
        for (HeldMotorAction action : values()) {
            if (action.id.equals(normalized) || action.name().toLowerCase(Locale.ROOT).equals(normalized)) {
                return action;
            }
        }
        throw new IllegalArgumentException("Unknown held motor action: " + value);
    }
}
