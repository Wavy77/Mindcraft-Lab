package com.wavy.andynative.mixin;

import com.google.gson.JsonObject;
import com.wavy.andynative.AndyNativeBodyClient;
import net.minecraft.client.network.ClientPlayNetworkHandler;
import net.minecraft.network.packet.s2c.play.BlockUpdateS2CPacket;
import net.minecraft.network.packet.s2c.play.ChunkDeltaUpdateS2CPacket;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ClientPlayNetworkHandler.class)
public abstract class ClientPlayNetworkHandlerMixin {
    @Inject(method = "onBlockUpdate", at = @At("RETURN"))
    private void andyNativeBody$observeServerBlock(BlockUpdateS2CPacket packet, CallbackInfo callback) {
        AndyNativeBodyClient.learningBlockObserved(packet.getPos(), packet.getState());
    }

    @Inject(method = "onChunkDeltaUpdate", at = @At("RETURN"))
    private void andyNativeBody$observeServerBlocks(ChunkDeltaUpdateS2CPacket packet, CallbackInfo callback) {
        packet.visitUpdates(AndyNativeBodyClient::learningBlockObserved);
    }

    @Inject(method = "sendChatCommand", at = @At("HEAD"))
    private void andyNativeBody$recordCommandSubmitted(String command, CallbackInfo callback) {
        JsonObject event = new JsonObject();
        event.addProperty("command", command);
        AndyNativeBodyClient.recordBodySemanticEvent("command.submitted", event);
    }
}
