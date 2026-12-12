package com.wavy.andynative.control;

import java.time.Duration;
import java.util.EnumMap;
import java.util.Map;

public final class MotorIntentBus {
    public static final long LIVE_INPUT_TIMEOUT_NANOS = Duration.ofSeconds(1).toNanos();

    private final Map<MotorSource, TimedIntent> intents = new EnumMap<>(MotorSource.class);
    private boolean teleopActive;
    private boolean replayActive;

    public synchronized void submit(MotorSource source, MotorSnapshot snapshot, long nowNanos) {
        if (source == MotorSource.NEUTRAL) {
            return;
        }
        TimedIntent previous = intents.get(source);
        MotorSnapshot combined = snapshot;
        if (previous != null) {
            combined = snapshot.withMouseDelta(previous.snapshot.mouseDx(), previous.snapshot.mouseDy());
        }
        intents.put(source, new TimedIntent(combined, nowNanos));
    }

    public synchronized void addMouseDelta(MotorSource source, double dx, double dy, long nowNanos) {
        TimedIntent current = intents.get(source);
        MotorSnapshot base = current == null ? MotorSnapshot.NEUTRAL : current.snapshot;
        intents.put(source, new TimedIntent(base.withMouseDelta(dx, dy), nowNanos));
    }

    public synchronized void setTeleopActive(boolean active) {
        teleopActive = active;
        if (!active) {
            intents.remove(MotorSource.TELEOP);
        }
    }

    public synchronized void setReplayActive(boolean active) {
        replayActive = active;
        if (!active) {
            intents.remove(MotorSource.REPLAY);
        }
    }

    /** Stop a child motor's inputs without ending its parent's replay/teleop ownership. */
    public synchronized void clearIntent(MotorSource source) {
        intents.remove(source);
    }

    /** End ownership as well as inputs; only the owning task/session should call this. */
    public synchronized void release(MotorSource source) {
        clearIntent(source);
        if (source == MotorSource.TELEOP) {
            teleopActive = false;
        } else if (source == MotorSource.REPLAY) {
            replayActive = false;
        }
    }

    public synchronized ResolvedIntent drain(long nowNanos) {
        MotorSource selected = selectSource(nowNanos);
        if (selected == MotorSource.NEUTRAL) {
            return new ResolvedIntent(MotorSource.NEUTRAL, MotorSnapshot.NEUTRAL);
        }

        TimedIntent timed = intents.get(selected);
        MotorSnapshot snapshot = timed.snapshot;
        intents.put(selected, new TimedIntent(snapshot.withoutMouseDelta(), timed.updatedNanos));
        return new ResolvedIntent(selected, snapshot);
    }

    public synchronized boolean isTeleopActive() {
        return teleopActive;
    }

    private MotorSource selectSource(long nowNanos) {
        if (teleopActive) {
            if (isFresh(MotorSource.TELEOP, nowNanos)) {
                return MotorSource.TELEOP;
            }
            teleopActive = false;
            intents.remove(MotorSource.TELEOP);
            return MotorSource.NEUTRAL;
        }
        if (isFresh(MotorSource.SAFETY, nowNanos)) {
            return MotorSource.SAFETY;
        }
        if (replayActive && intents.containsKey(MotorSource.REPLAY)) {
            return MotorSource.REPLAY;
        }
        return isFresh(MotorSource.AUTONOMOUS, nowNanos) ? MotorSource.AUTONOMOUS : MotorSource.NEUTRAL;
    }

    private boolean isFresh(MotorSource source, long nowNanos) {
        TimedIntent timed = intents.get(source);
        return timed != null && nowNanos - timed.updatedNanos <= LIVE_INPUT_TIMEOUT_NANOS;
    }

    private record TimedIntent(MotorSnapshot snapshot, long updatedNanos) {
    }

    public record ResolvedIntent(MotorSource source, MotorSnapshot snapshot) {
    }
}
