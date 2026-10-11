package com.wavy.andynative.hud;

import com.wavy.andynative.AndyNativeBodyClient;
import java.util.Locale;
import java.util.function.Supplier;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.util.Identifier;

/** Operator-only, read-only meters above the vanilla health/action-bar area. */
public final class ConceptActivationHud {
    private long lastReceived = -1;
    private long transitionStart;
    private double fromSurface, fromCave, targetSurface, targetCave, fromLava, targetLava;
    private boolean wasAvailable;
    private boolean lavaWasAvailable;

    public static void register(Supplier<ConceptHudState> provider) {
        ConceptActivationHud hud = new ConceptActivationHud();
        HudElementRegistry.attachElementBefore(VanillaHudElements.CHAT,
            Identifier.of(AndyNativeBodyClient.MOD_ID, "concept_activation_operator"),
            (context, tickCounter) -> hud.render(context, provider.get()));
    }

    private void render(DrawContext context, ConceptHudState state) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.player == null || client.options.hudHidden) return;
        long now = System.nanoTime();
        if (state.available() && (!wasAvailable || lastReceived != state.receivedNanos())) {
            double fraction = fraction(now);
            fromSurface = wasAvailable ? interpolate(fromSurface, targetSurface, fraction) : state.surface();
            fromCave = wasAvailable ? interpolate(fromCave, targetCave, fraction) : state.cave();
            targetSurface = state.surface();
            targetCave = state.cave();
            fromLava = lavaWasAvailable ? interpolate(fromLava, targetLava, fraction) : state.lavaPool();
            targetLava = state.lavaPool();
            transitionStart = now;
            lastReceived = state.receivedNanos();
        }
        wasAvailable = state.available();
        lavaWasAvailable = state.lavaFresh(now);
        int width = 206;
        int x = Math.max(2, context.getScaledWindowWidth() / 2 - width / 2);
        int heartRows = Math.max(1, (int) Math.ceil((client.player.getMaxHealth() + client.player.getAbsorptionAmount()) / 20.0));
        int heartSpacing = Math.max(3, 10 - (heartRows - 2));
        int occupied = (heartRows - 1) * heartSpacing + (client.player.getArmor() > 0 ? 10 : 0);
        if (client.player.isSubmergedInWater() || client.player.getAir() < client.player.getMaxAir()) occupied = Math.max(occupied, 10);
        // Bottom of the final row is four GUI pixels above the uppermost heart/armor row.
        int y = Math.max(2, context.getScaledWindowHeight() - 80 - occupied);
        double fraction = fraction(now);
        row(context, "SURFACE", x, y, interpolate(fromSurface, targetSurface, fraction), 0xFF5DCB82, state.available(), state.coverage());
        row(context, "CAVE", x, y + 13, interpolate(fromCave, targetCave, fraction), 0xFFB09BDF, state.available(), state.coverage());
        row(context, "LAVA POOL", x, y + 26, interpolate(fromLava, targetLava, fraction), 0xFFFF9C48, lavaWasAvailable, 1);
    }

    private void row(DrawContext context, String label, int x, int y, double value, int color, boolean available, double coverage) {
        var text = MinecraftClient.getInstance().textRenderer;
        context.fill(x - 2, y - 1, x + 204, y + 11, 0xA0101010);
        context.drawTextWithShadow(text, label, x, y + 1, 0xFFFFFFFF);
        int start = x + 72, width = 90;
        context.fill(start, y + 3, start + width, y + 8, 0xFF454545);
        if (available) {
            int marker = start + (int) Math.round(Math.max(0, Math.min(1, value)) * (width - 1));
            context.fill(start, y + 3, marker + 1, y + 8, color);
            context.fill(marker, y + 1, marker + 2, y + 10, 0xFFFFFFFF);
        }
        String number = available ? String.format(Locale.ROOT, "%.2f%s", value, coverage < 1 ? "*" : "") : "--";
        context.drawTextWithShadow(text, number, x + 168, y + 1, available ? color : 0xFFAAAAAA);
    }

    private double fraction(long now) { return Math.max(0, Math.min(1, (now - transitionStart) / 500_000_000.0)); }
    private static double interpolate(double from, double to, double fraction) { return from + (to - from) * fraction; }
}
