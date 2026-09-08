package com.wavy.andynative;

import com.wavy.andynative.config.ClientRole;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import net.minecraft.util.Identifier;

public final class AndyKeybindings {
    private static final KeyBinding.Category CATEGORY = KeyBinding.Category.create(
        Identifier.of("andy_native_body", "controls")
    );

    private static final KeyBinding TELEOP = new KeyBinding(
        "key.andy_native_body.toggle_teleoperation",
        InputUtil.Type.KEYSYM,
        InputUtil.GLFW_KEY_F5,
        CATEGORY
    );

    private static final KeyBinding RECORD = new KeyBinding(
        "key.andy_native_body.toggle_recording",
        InputUtil.Type.KEYSYM,
        InputUtil.GLFW_KEY_F6,
        CATEGORY
    );

    private static final KeyBinding MOTOR_HUD = new KeyBinding(
        "key.andy_native_body.toggle_motor_hud",
        InputUtil.Type.KEYSYM,
        InputUtil.GLFW_KEY_F9,
        CATEGORY
    );

    private static final KeyBinding VISION_MODE = new KeyBinding(
        "key.andy_native_body.toggle_vision_mode",
        InputUtil.Type.KEYSYM,
        InputUtil.GLFW_KEY_F8,
        CATEGORY
    );

    private static boolean registered;

    private AndyKeybindings() {
    }

    public static void register(ClientRole role) {
        if (registered) {
            return;
        }
        KeyBindingHelper.registerKeyBinding(TELEOP);
        KeyBindingHelper.registerKeyBinding(RECORD);
        KeyBindingHelper.registerKeyBinding(MOTOR_HUD);
        if (role == ClientRole.BODY) {
            KeyBindingHelper.registerKeyBinding(VISION_MODE);
        }
        registered = true;
    }

    public static void handleOperator(MinecraftClient client, OperatorController operator) {
        while (TELEOP.wasPressed()) {
            consumePerspectiveConflict(client);
            operator.toggleTeleop(client);
        }
        while (RECORD.wasPressed()) {
            operator.toggleRecording(client);
        }
        handleHud(client, operator);
    }

    public static void handleBody(MinecraftClient client, BodyRuntime body) {
        VisionModeController.syncFromResourcePacks(client);
        while (VISION_MODE.wasPressed()) {
            VisionModeController.toggle(client);
        }
        handleHud(client, body);
    }

    private static void handleHud(MinecraftClient client, com.wavy.andynative.hud.MotorHudStateProvider provider) {
        while (MOTOR_HUD.wasPressed()) {
            boolean visible = provider.toggleMotorHud();
            if (client.player != null) {
                client.player.sendMessage(
                    net.minecraft.text.Text.translatable(visible
                        ? "andy_native_body.motor_hud.enabled"
                        : "andy_native_body.motor_hud.disabled"),
                    true
                );
            }
        }
    }

    private static void consumePerspectiveConflict(MinecraftClient client) {
        if (!TELEOP.getBoundKeyTranslationKey().equals(client.options.togglePerspectiveKey.getBoundKeyTranslationKey())) {
            return;
        }
        while (client.options.togglePerspectiveKey.wasPressed()) {
            // This physical press belongs to Andy teleoperation, not perspective toggle.
        }
    }
}
