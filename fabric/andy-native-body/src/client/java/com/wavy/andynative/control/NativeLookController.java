package com.wavy.andynative.control;

import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;

public final class NativeLookController {
    private static final double MAX_MOUSE_COUNTS_PER_TICK = 20.0;

    private NativeLookController() {
    }

    public static Aim aimAt(MinecraftClient client, Vec3d point) {
        Vec3d delta = point.subtract(client.player.getEyePos());
        double horizontal = Math.hypot(delta.x, delta.z);
        float desiredYaw = (float) Math.toDegrees(Math.atan2(-delta.x, delta.z));
        float desiredPitch = (float) -Math.toDegrees(Math.atan2(delta.y, horizontal));
        float yawError = MathHelper.wrapDegrees(desiredYaw - client.player.getYaw());
        float pitchError = desiredPitch - client.player.getPitch();
        return new Aim(
            yawError,
            pitchError,
            rawCounts(client, yawError),
            rawCounts(client, pitchError)
        );
    }

    private static double rawCounts(MinecraftClient client, double degrees) {
        return MathHelper.clamp(
            MouseCountScaler.rawCountsForDegrees(degrees, client.options.getMouseSensitivity().getValue()),
            -MAX_MOUSE_COUNTS_PER_TICK,
            MAX_MOUSE_COUNTS_PER_TICK
        );
    }

    public record Aim(double yawError, double pitchError, double mouseDx, double mouseDy) {
        public boolean aligned(double toleranceDegrees) {
            return Math.abs(yawError) <= toleranceDegrees && Math.abs(pitchError) <= toleranceDegrees;
        }
    }
}
