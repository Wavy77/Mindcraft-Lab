package com.wavy.andynative.mixin;

import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import com.wavy.andynative.AndyNativeBodyClient;
import net.minecraft.client.option.KeyBinding;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(KeyBinding.class)
public abstract class TeleopKeyBindingMixin {
    @ModifyReturnValue(method = "isPressed", at = @At("RETURN"))
    private boolean andyNativeBody$includeTouchInput(boolean physical) {
        return physical || AndyNativeBodyClient.touchKeyHeld((KeyBinding) (Object) this);
    }
}
