package com.wavy.andynative;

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

    private static boolean registered;

    private AndyKeybindings() {
    }

    public static void register() {
        if (registered) {
            return;
        }
        KeyBindingHelper.registerKeyBinding(TELEOP);
        KeyBindingHelper.registerKeyBinding(RECORD);
        registered = true;
    }

    public static void handle(MinecraftClient client, OperatorController operator) {
        while (TELEOP.wasPressed()) {
            consumePerspectiveConflict(client);
            operator.toggleTeleop(client);
        }
        while (RECORD.wasPressed()) {
            operator.toggleRecording(client);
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
