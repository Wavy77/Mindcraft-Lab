package com.wavy.andynative.hud;

import net.minecraft.client.MinecraftClient;

public interface MotorHudStateProvider {
    MotorHudState motorHudState(MinecraftClient client);

    boolean isMotorHudVisible();

    boolean toggleMotorHud();
}
