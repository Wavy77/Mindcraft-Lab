package com.wavy.andynative.control;

import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;

public final class NativeLookController {
    /** 300 degrees/second at Minecraft's 20 client ticks per second. A full
     * about-face remains visible (~0.6 s) without stalling navigation. */
    public static final double MAX_YAW_DEGREES_PER_TICK = 15.0;
    /** Vertical mouse motion has a smaller useful range than yaw. Ten degrees
     * per tick keeps a full level-to-downward adjustment visible (~0.45 s for
     * 90 degrees) while remaining responsive for mining. */
    public static final double MAX_PITCH_DEGREES_PER_TICK = 10.0;
    /** Opt-in vertical combo rate: an up/down reversal takes four ticks (~0.2 s). */
    public static final double FAST_VERTICAL_PITCH_DEGREES_PER_TICK = 45.0;

    private NativeLookController() {
    }

    public static Aim aimAt(MinecraftClient client, Vec3d point) {
        return aimAt(client, point, MAX_PITCH_DEGREES_PER_TICK);
    }

    /** Custom pitch rate only; yaw limiting and uncapped alignment errors are unchanged. */
    public static Aim aimAt(MinecraftClient client, Vec3d point, double maxPitchDegreesPerTick) {
        Vec3d delta = point.subtract(client.player.getEyePos());
        double horizontal = Math.hypot(delta.x, delta.z);
        float desiredYaw = (float) Math.toDegrees(Math.atan2(-delta.x, delta.z));
        float desiredPitch = (float) -Math.toDegrees(Math.atan2(delta.y, horizontal));
        float yawError = (float) shortestYawError(desiredYaw, client.player.getYaw());
        float pitchError = desiredPitch - client.player.getPitch();
        return new Aim(
            yawError,
            pitchError,
            yawCounts(client, yawError),
            pitchCounts(client, pitchError, maxPitchDegreesPerTick)
        );
    }

    /** A vertical ray has no meaningful yaw; preserve heading while pitching. */
    public static Aim aimVertical(MinecraftClient client, boolean upward) {
        double error = (upward ? -90 : 90) - client.player.getPitch();
        return new Aim(0, error, 0, pitchCounts(client, error));
    }

    /** Signed least-angle rotation from current yaw to desired yaw. */
    public static double shortestYawError(double desiredYaw, double currentYaw) {
        return MathHelper.wrapDegrees(desiredYaw - currentYaw);
    }

    /** Converts a full shortest-path yaw error into one human-visible tick of
     * mouse input. The error itself remains uncapped for alignment decisions. */
    public static double yawCounts(MinecraftClient client, double yawError) {
        return rawCounts(
            client,
            limitedYawStep(yawError),
            client.options.getInvertMouseX().getValue()
        );
    }

    public static double pitchCounts(MinecraftClient client, double pitchError) {
        return pitchCounts(client, pitchError, MAX_PITCH_DEGREES_PER_TICK);
    }

    public static double pitchCounts(MinecraftClient client, double pitchError, double maxDegreesPerTick) {
        return rawCounts(
            client,
            limitedPitchStep(pitchError, maxDegreesPerTick),
            client.options.getInvertMouseY().getValue()
        );
    }

    static double limitedYawStep(double yawError) {
        return MathHelper.clamp(
            yawError,
            -MAX_YAW_DEGREES_PER_TICK,
            MAX_YAW_DEGREES_PER_TICK
        );
    }

    static double limitedPitchStep(double pitchError) {
        return limitedPitchStep(pitchError, MAX_PITCH_DEGREES_PER_TICK);
    }

    static double limitedPitchStep(double pitchError, double maxDegreesPerTick) {
        if (!Double.isFinite(maxDegreesPerTick) || maxDegreesPerTick <= 0) {
            throw new IllegalArgumentException("pitch limit must be finite and positive");
        }
        return MathHelper.clamp(
            pitchError,
            -maxDegreesPerTick,
            maxDegreesPerTick
        );
    }

    private static double rawCounts(MinecraftClient client, double degrees, boolean inverted) {
        return MouseCountScaler.rawCountsForDegrees(
            degrees,
            client.options.getMouseSensitivity().getValue(),
            inverted
        );
    }

    public record Aim(double yawError, double pitchError, double mouseDx, double mouseDy) {
        public boolean aligned(double toleranceDegrees) {
            return Math.abs(yawError) <= toleranceDegrees && Math.abs(pitchError) <= toleranceDegrees;
        }
    }
}
