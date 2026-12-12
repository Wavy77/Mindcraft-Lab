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

    private static final KeyBinding CONCEPT_HUD = new KeyBinding(
        "key.andy_native_body.toggle_concept_hud", InputUtil.Type.KEYSYM, InputUtil.GLFW_KEY_U, CATEGORY);
    private static final KeyBinding TREE_SETTINGS=new KeyBinding("key.andy_native_body.tree_harvest_settings",InputUtil.Type.KEYSYM,InputUtil.GLFW_KEY_F7,CATEGORY);
    private static final KeyBinding DIFFUSER_PAUSE = new KeyBinding(
        "key.andy_native_body.physics_diffuser_pause", InputUtil.Type.KEYSYM, InputUtil.GLFW_KEY_F4, CATEGORY);
    private static boolean checkedConceptKey;

    public static String diffuserPauseKey() { return DIFFUSER_PAUSE.getBoundKeyLocalizedText().getString(); }
    private static boolean registered;

    private AndyKeybindings() {
    }

    public static void register(ClientRole role) {
        if (registered) {
            return;
        }
        if (role == ClientRole.OPERATOR) {
            KeyBindingHelper.registerKeyBinding(CONCEPT_HUD);
            KeyBindingHelper.registerKeyBinding(TREE_SETTINGS);
            KeyBindingHelper.registerKeyBinding(DIFFUSER_PAUSE);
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
        while (DIFFUSER_PAUSE.wasPressed()) operator.togglePhysicsDiffuserPause(client);
        while(TREE_SETTINGS.wasPressed())operator.openTreeHarvestSettings(client);
        if (!checkedConceptKey) {
            checkedConceptKey = true;
            // Respect saved remaps. Resolve only a collision with the proposed default.
            if (CONCEPT_HUD.getBoundKeyTranslationKey().equals("key.keyboard.u")) {
                for (int code : new int[]{InputUtil.GLFW_KEY_U, InputUtil.GLFW_KEY_SEMICOLON, InputUtil.GLFW_KEY_BACKSLASH, InputUtil.GLFW_KEY_F12}) {
                    var key = InputUtil.Type.KEYSYM.createFromCode(code);
                    boolean used = java.util.Arrays.stream(client.options.allKeys).anyMatch(binding -> binding != CONCEPT_HUD
                        && binding.getBoundKeyTranslationKey().equals(key.getTranslationKey()));
                    if (!used) { CONCEPT_HUD.setBoundKey(key);KeyBinding.updateKeysByCode();client.options.write();break; }
                }
            }
        }
        while (CONCEPT_HUD.wasPressed()) {
            if (client.currentScreen == null) {
                var mode=operator.cycleConceptHud();
                if(client.player!=null)client.player.sendMessage(net.minecraft.text.Text.translatable(
                    "andy_native_body.concept_hud.mode",net.minecraft.text.Text.translatable(mode.translationKey()),
                    CONCEPT_HUD.getBoundKeyLocalizedText(),net.minecraft.text.Text.translatable(mode.next().translationKey())),true);
            }
        }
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
