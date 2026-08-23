package com.wavy.andynative.control;

import com.wavy.andynative.mixin.HandledScreenAccessor;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.screen.ingame.HandledScreen;
import net.minecraft.client.input.KeyInput;
import net.minecraft.client.input.MouseInput;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import net.minecraft.screen.slot.Slot;

/** Routes synthetic GUI actions through the same key-binding and screen handlers used by physical input. */
public final class NativeGuiInput {
    private NativeGuiInput() {
    }

    public static void pressKeyBinding(KeyBinding binding) {
        InputUtil.Key key = InputUtil.fromTranslationKey(binding.getBoundKeyTranslationKey());
        KeyBinding.onKeyPressed(key);
        KeyBinding.setKeyPressed(key, false);
    }

    public static void pressScreenBinding(Screen screen, KeyBinding binding) {
        InputUtil.Key key = InputUtil.fromTranslationKey(binding.getBoundKeyTranslationKey());
        screen.keyPressed(new KeyInput(key.getCode(), 0, 0));
    }

    public static void pressEscape(Screen screen) {
        screen.keyPressed(new KeyInput(InputUtil.GLFW_KEY_ESCAPE, 0, 0));
    }

    public static boolean clickSlot(HandledScreen<?> screen, Slot slot, boolean shift) {
        return clickSlot(screen, slot, 0, shift);
    }

    public static boolean rightClickSlot(HandledScreen<?> screen, Slot slot) {
        return clickSlot(screen, slot, 1, false);
    }

    private static boolean clickSlot(HandledScreen<?> screen, Slot slot, int button, boolean shift) {
        HandledScreenAccessor accessor = (HandledScreenAccessor) screen;
        MouseInput mouse = new MouseInput(button, shift ? InputUtil.GLFW_MOD_SHIFT : 0);
        Click click = new Click(
            accessor.andyNativeBody$getX() + slot.x + 8.0,
            accessor.andyNativeBody$getY() + slot.y + 8.0,
            mouse
        );
        boolean accepted = screen.mouseClicked(click, false);
        screen.mouseReleased(click);
        return accepted;
    }
}
