package com.wavy.andynative;

import com.wavy.andynative.config.ClientRole;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.input.KeyInput;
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

    private static final KeyBinding HELD_MOTOR_ACTION = new KeyBinding(
        "key.andy_native_body.held_motor_action",
        InputUtil.Type.KEYSYM,
        InputUtil.GLFW_KEY_Y,
        CATEGORY
    );

    private static final KeyBinding PERCEPTION_VIEW = new KeyBinding(
        "key.andy_native_body.perception_view", InputUtil.Type.KEYSYM, InputUtil.GLFW_KEY_F10, CATEGORY);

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
        KeyBindingHelper.registerKeyBinding(HELD_MOTOR_ACTION);
        if (role == ClientRole.BODY) {
            KeyBindingHelper.registerKeyBinding(VISION_MODE);
            KeyBindingHelper.registerKeyBinding(PERCEPTION_VIEW);
        }
        registered = true;
    }

    public static void handleOperator(MinecraftClient client, OperatorController operator) {
        operator.setHeldMotorSignal(HELD_MOTOR_ACTION.isPressed());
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
        body.setLocalHeldMotorSignal(client, HELD_MOTOR_ACTION.isPressed());
        VisionModeController.syncFromResourcePacks(client);
        while (VISION_MODE.wasPressed()) {
            VisionModeController.toggle(client);
        }
        while (PERCEPTION_VIEW.wasPressed()) com.wavy.andynative.hud.PerceptionView.cycle(client);
        handleHud(client, body);
    }

    public static boolean handleRawBodyKey(MinecraftClient client, BodyRuntime body, KeyInput input, int action) {
        if (TELEOP.matchesKey(input)) {
            if (action == org.lwjgl.glfw.GLFW.GLFW_PRESS) {
                body.toggleDirectTeleoperation(client);
            }
            return true;
        }
        if (RECORD.matchesKey(input)) {
            if (action == org.lwjgl.glfw.GLFW.GLFW_PRESS) {
                body.toggleDirectRecording(client);
            }
            return true;
        }
        return false;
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
