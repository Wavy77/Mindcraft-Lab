package com.wavy.andynative.hud;

import com.wavy.andynative.AndyNativeBodyClient;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.util.Identifier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class MotorStateHud {
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/motor_hud");
    private static final int MARGIN = 8;
    private static final int ORIGIN_Y = 8;
    private static final int KEY = 22;
    private static final int GAP = 3;
    private static final int PANEL_WIDTH = 115;
    private static final int CONTROL_WIDTH = KEY * 3 + GAP * 2;
    private static final int INACTIVE = 0xA0202020;
    private static final int BORDER = 0xD0FFFFFF;
    private static final int TEXT = 0xFFFFFFFF;
    private static MotorHudStateProvider registeredProvider;

    private MotorStateHud() {
    }

    public static void register(MotorHudStateProvider provider, String viewerRole) {
        registeredProvider=provider;
        Identifier hudId = Identifier.of(
            AndyNativeBodyClient.MOD_ID,
            "motor_state_" + viewerRole.toLowerCase()
        );
        boolean[] renderLogState = { false, false };
        HudElementRegistry.attachElementBefore(
            VanillaHudElements.CHAT,
            hudId,
            (context, tickCounter) -> render(context, provider, viewerRole, renderLogState)
        );
        LOGGER.info("Registered Andy motor-state HUD for {}", viewerRole);
    }

    private static void render(
        DrawContext context,
        MotorHudStateProvider provider,
        String viewerRole,
        boolean[] renderLogState
    ) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.player == null || client.options.hudHidden || !provider.isMotorHudVisible()) return;
        if (!renderLogState[0]) {
            renderLogState[0] = true;
            LOGGER.info("Rendered Andy motor-state HUD for {} in world", viewerRole);
        }

        MotorHudState state = provider.motorHudState(client);
        if (state.connected() && !renderLogState[1]) {
            renderLogState[1] = true;
            LOGGER.info("Rendered live Andy motor telemetry for {} source={}", viewerRole, state.source());
        }
        MotorSnapshot motor = state.motor();
        MotorSource source = state.source();
        TextRenderer text = client.textRenderer;
        int active = sourceColor(source);
        int x = originX(context.getScaledWindowWidth());
        int controlsX = x + PANEL_WIDTH - CONTROL_WIDTH;
        int y = ORIGIN_Y;

        String status = state.connected() ? "ANDY " + source.name() : "ANDY OFFLINE";
        drawBox(context, text, status, x, y, PANEL_WIDTH, 16, state.connected(), active);
        y += 16 + GAP;

        drawBox(context, text, "W", controlsX + KEY + GAP, y, KEY, KEY, motor.forward(), active);
        y += KEY + GAP;
        drawBox(context, text, "A", controlsX, y, KEY, KEY, motor.left(), active);
        drawBox(context, text, "S", controlsX + KEY + GAP, y, KEY, KEY, motor.backward(), active);
        drawBox(context, text, "D", controlsX + (KEY + GAP) * 2, y, KEY, KEY, motor.right(), active);
        y += KEY + GAP;

        drawBox(context, text, "SHIFT", controlsX, y, KEY * 2 + GAP, 16, motor.sneak(), active);
        drawBox(context, text, "JUMP", controlsX + (KEY + GAP) * 2, y, KEY, 16, motor.jump(), active);
        y += 16 + GAP;
        drawBox(context, text, "SPRINT", controlsX, y, CONTROL_WIDTH, 16, motor.sprint(), active);
        y += 16 + GAP;
        drawBox(context, text, "LMB", controlsX, y, KEY * 2 + GAP, 18, motor.attack(), active);
        drawBox(context, text, "RMB", controlsX + KEY * 2 + GAP * 2, y, KEY, 18, motor.use(), active);
        y += 18 + GAP;

        for (int slot = 0; slot < 9; slot++) {
            drawBox(context, text, Integer.toString(slot + 1), x + slot * 13, y, 11, 14, slot == state.selectedHotbarSlot(), active);
        }
    }

    static int originX(int scaledWindowWidth) {
        return Math.max(MARGIN, scaledWindowWidth - MARGIN - PANEL_WIDTH);
    }
    static boolean visible() {
        return registeredProvider!=null && registeredProvider.isMotorHudVisible();
    }
    static int bottom() {return ORIGIN_Y+16+GAP+2*(KEY+GAP)+2*(16+GAP)+18+GAP+14;}

    private static void drawBox(
        DrawContext context,
        TextRenderer text,
        String label,
        int x,
        int y,
        int width,
        int height,
        boolean pressed,
        int active
    ) {
        int background = pressed ? active : INACTIVE;
        context.fill(x, y, x + width, y + height, background);
        context.drawStrokedRectangle(x, y, width, height, pressed ? 0xFFFFFFFF : BORDER);
        context.drawCenteredTextWithShadow(text, label, x + width / 2, y + (height - text.fontHeight) / 2, TEXT);
    }

    static int sourceColor(MotorSource source) {
        return switch (source) {
            case TELEOP -> 0xE033AA55;
            case SAFETY -> 0xE0EE7733;
            case REPLAY -> 0xE09555DD;
            case AUTONOMOUS -> 0xE02A9FD6;
            case NEUTRAL -> 0xE0606060;
        };
    }
}
