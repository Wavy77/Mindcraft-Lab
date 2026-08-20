package com.wavy.andynative.hud;

import com.wavy.andynative.AndyNativeBodyClient;
import com.wavy.andynative.BodyRuntime;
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

public final class BodyMotorHud {
    private static final Identifier HUD_ID = Identifier.of(AndyNativeBodyClient.MOD_ID, "motor_state");
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/motor_hud");
    private static final int ORIGIN_X = 8;
    private static final int ORIGIN_Y = 8;
    private static final int KEY = 22;
    private static final int GAP = 3;
    private static final int INACTIVE = 0xA0202020;
    private static final int BORDER = 0xD0FFFFFF;
    private static final int TEXT = 0xFFFFFFFF;
    private static boolean registered;
    private static boolean firstRenderLogged;

    private BodyMotorHud() {
    }

    public static synchronized void register(BodyRuntime body) {
        if (registered) return;
        HudElementRegistry.attachElementBefore(
            VanillaHudElements.CHAT,
            HUD_ID,
            (context, tickCounter) -> render(context, body)
        );
        registered = true;
        LOGGER.info("Registered Andy BODY motor-state HUD");
    }

    private static void render(DrawContext context, BodyRuntime body) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.player == null || client.options.hudHidden) return;
        if (!firstRenderLogged) {
            firstRenderLogged = true;
            LOGGER.info("Rendered Andy BODY motor-state HUD in world");
        }

        MotorSnapshot motor = body.appliedMotorSnapshot();
        MotorSource source = body.appliedMotorSource();
        TextRenderer text = client.textRenderer;
        int active = sourceColor(source);
        int x = ORIGIN_X;
        int y = ORIGIN_Y;

        drawBox(context, text, "SOURCE " + source.name(), x, y, KEY * 3 + GAP * 2, 16, source != MotorSource.NEUTRAL, active);
        y += 16 + GAP;

        drawBox(context, text, "W", x + KEY + GAP, y, KEY, KEY, motor.forward(), active);
        y += KEY + GAP;
        drawBox(context, text, "A", x, y, KEY, KEY, motor.left(), active);
        drawBox(context, text, "S", x + KEY + GAP, y, KEY, KEY, motor.backward(), active);
        drawBox(context, text, "D", x + (KEY + GAP) * 2, y, KEY, KEY, motor.right(), active);
        y += KEY + GAP;

        drawBox(context, text, "SHIFT", x, y, KEY * 2 + GAP, 16, motor.sneak(), active);
        drawBox(context, text, "JUMP", x + (KEY + GAP) * 2, y, KEY, 16, motor.jump(), active);
        y += 16 + GAP;
        drawBox(context, text, "SPRINT", x, y, KEY * 3 + GAP * 2, 16, motor.sprint(), active);
        y += 16 + GAP;
        drawBox(context, text, "LMB", x, y, KEY * 2 + GAP, 18, motor.attack(), active);
        drawBox(context, text, "RMB", x + KEY * 2 + GAP * 2, y, KEY, 18, motor.use(), active);
        y += 18 + GAP;

        int selectedSlot = client.player.getInventory().getSelectedSlot();
        for (int slot = 0; slot < 9; slot++) {
            drawBox(context, text, Integer.toString(slot + 1), x + slot * 13, y, 11, 14, slot == selectedSlot, active);
        }
    }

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
            case REPLAY -> 0xE09555DD;
            case AUTONOMOUS -> 0xE02A9FD6;
            case NEUTRAL -> 0xE0606060;
        };
    }
}
