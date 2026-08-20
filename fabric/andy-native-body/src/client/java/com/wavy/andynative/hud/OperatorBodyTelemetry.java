package com.wavy.andynative.hud;

import com.google.gson.JsonObject;
import com.wavy.andynative.control.MotorSnapshot;
import com.wavy.andynative.control.MotorSource;
import com.wavy.andynative.protocol.ProtocolEnvelope;
import java.time.Duration;

public final class OperatorBodyTelemetry {
    static final long STALE_AFTER_NANOS = Duration.ofSeconds(1).toNanos();

    private volatile MotorSnapshot motor = MotorSnapshot.NEUTRAL;
    private volatile MotorSource source = MotorSource.NEUTRAL;
    private volatile int selectedHotbarSlot = -1;
    private volatile long receivedNanos;

    public void accept(ProtocolEnvelope envelope) {
        accept(envelope, System.nanoTime());
    }

    void accept(ProtocolEnvelope envelope, long nowNanos) {
        if (!"state.telemetry".equals(envelope.type())) return;
        JsonObject payload = envelope.payload();
        motor = payload.has("motor") && payload.get("motor").isJsonObject()
            ? MotorSnapshot.fromJson(payload.getAsJsonObject("motor"))
            : MotorSnapshot.NEUTRAL;
        source = MotorSource.parse(payload.has("motor_source") ? payload.get("motor_source").getAsString() : "NEUTRAL");
        selectedHotbarSlot = payload.has("hotbar_slot") ? payload.get("hotbar_slot").getAsInt() : -1;
        receivedNanos = nowNanos;
    }

    public MotorHudState snapshot(boolean ipcConnected) {
        return snapshot(ipcConnected, System.nanoTime());
    }

    MotorHudState snapshot(boolean ipcConnected, long nowNanos) {
        if (!ipcConnected || receivedNanos == 0L || nowNanos - receivedNanos > STALE_AFTER_NANOS) {
            return MotorHudState.OFFLINE;
        }
        return new MotorHudState(motor, source, selectedHotbarSlot, true);
    }
}
