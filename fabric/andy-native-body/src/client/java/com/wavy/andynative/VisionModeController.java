package com.wavy.andynative;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.TextureFilteringMode;
import net.minecraft.resource.ResourcePackManager;
import net.minecraft.text.Text;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Owns the BODY-only, hot-reloadable deterministic vision resource pack. */
public final class VisionModeController {
    public static final String PACK_ID = "file/nd-vision-1.21.11";
    private static final Logger LOGGER = LoggerFactory.getLogger("andy_native_body/vision");

    private static boolean synchronizedOnce;
    private static boolean enabled;
    private static boolean reloading;
    private static VisionOptions normalOptions;

    private VisionModeController() {
    }

    public static synchronized boolean isEnabled() {
        return enabled;
    }

    public static synchronized void syncFromResourcePacks(MinecraftClient client) {
        if (synchronizedOnce) {
            return;
        }
        enabled = client.getResourcePackManager().getEnabledIds().contains(PACK_ID);
        synchronizedOnce = true;
        LOGGER.info("ND vision mode initial state: {}", enabled ? "ON" : "OFF");
    }

    public static synchronized void toggle(MinecraftClient client) {
        if (reloading) {
            send(client, "andy_native_body.vision.reloading");
            return;
        }

        ResourcePackManager manager = client.getResourcePackManager();
        manager.scanPacks();
        if (!manager.hasProfile(PACK_ID)) {
            send(client, "andy_native_body.vision.missing");
            LOGGER.error("ND vision resource pack {} is not installed in {}", PACK_ID, client.getResourcePackDir());
            return;
        }

        List<String> previous = new ArrayList<>(manager.getEnabledIds());
        VisionOptions previousOptions = VisionOptions.capture(client);
        boolean next = !manager.getEnabledIds().contains(PACK_ID);
        boolean changed = next ? manager.enable(PACK_ID) : manager.disable(PACK_ID);
        if (!changed) {
            send(client, "andy_native_body.vision.failed");
            return;
        }

        enabled = next;
        reloading = true;
        if (next) {
            normalOptions = previousOptions;
            VisionOptions.deterministic().apply(client);
        } else if (normalOptions != null) {
            normalOptions.apply(client);
        }
        send(client, next ? "andy_native_body.vision.enabling" : "andy_native_body.vision.disabling");
        client.reloadResources().whenComplete((ignored, error) -> client.execute(
            () -> finishReload(client, previous, previousOptions, next, error)
        ));
    }

    private static synchronized void finishReload(
        MinecraftClient client,
        List<String> previous,
        VisionOptions previousOptions,
        boolean requested,
        Throwable error
    ) {
        reloading = false;
        if (error == null) {
            enabled = requested;
            if (!enabled) {
                normalOptions = null;
            }
            LOGGER.info("ND vision mode {}", enabled ? "enabled" : "disabled");
            send(client, enabled ? "andy_native_body.vision.enabled" : "andy_native_body.vision.disabled");
            return;
        }

        LOGGER.error("ND vision resource reload failed; restoring previous resource packs", error);
        ResourcePackManager manager = client.getResourcePackManager();
        manager.scanPacks();
        manager.setEnabledProfiles(previous);
        enabled = previous.contains(PACK_ID);
        previousOptions.apply(client);
        client.reloadResources();
        send(client, "andy_native_body.vision.failed");
    }

    private static void send(MinecraftClient client, String translationKey) {
        if (client.player != null) {
            client.player.sendMessage(Text.translatable(translationKey), true);
        }
    }

    private record VisionOptions(
        int mipmapLevels,
        TextureFilteringMode textureFiltering,
        int anisotropy,
        int biomeBlendRadius,
        boolean ambientOcclusion
    ) {
        static VisionOptions capture(MinecraftClient client) {
            return new VisionOptions(
                client.options.getMipmapLevels().getValue(),
                client.options.getTextureFiltering().getValue(),
                client.options.getMaxAnisotropy().getValue(),
                client.options.getBiomeBlendRadius().getValue(),
                client.options.getAo().getValue()
            );
        }

        static VisionOptions deterministic() {
            return new VisionOptions(0, TextureFilteringMode.NONE, 1, 0, false);
        }

        void apply(MinecraftClient client) {
            client.options.getMipmapLevels().setValue(mipmapLevels);
            client.options.getTextureFiltering().setValue(textureFiltering);
            client.options.getMaxAnisotropy().setValue(anisotropy);
            client.options.getBiomeBlendRadius().setValue(biomeBlendRadius);
            client.options.getAo().setValue(ambientOcclusion);
        }
    }
}
