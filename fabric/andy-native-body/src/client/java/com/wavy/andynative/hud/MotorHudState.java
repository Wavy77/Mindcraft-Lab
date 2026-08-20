package com.wavy.andynative.hud;

import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;

public record MotorHudState(
    MotorSnapshot motor,
    MotorSource source,
    int selectedHotbarSlot,
    boolean connected
) {
    public static final MotorHudState OFFLINE = new MotorHudState(
        MotorSnapshot.NEUTRAL,
        MotorSource.NEUTRAL,
        -1,
        false
    );
}
