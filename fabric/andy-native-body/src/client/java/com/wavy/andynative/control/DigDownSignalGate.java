package com.wavy.andynative.control;

/** Combines a local held level with a leased remote held level. */
public final class DigDownSignalGate {
    private final long remoteLeaseNanos;
    private boolean localActive;
    private boolean remoteActive;
    private long remoteDeadlineNanos;

    public DigDownSignalGate(long remoteLeaseNanos) {
        if (remoteLeaseNanos <= 0L) {
            throw new IllegalArgumentException("remoteLeaseNanos must be positive");
        }
        this.remoteLeaseNanos = remoteLeaseNanos;
    }

    public synchronized void setLocal(boolean active) {
        localActive = active;
    }

    public synchronized void acceptRemote(boolean active, long nowNanos) {
        remoteActive = active;
        remoteDeadlineNanos = active
            ? saturatedAdd(nowNanos, remoteLeaseNanos)
            : 0L;
    }

    public synchronized boolean active(long nowNanos) {
        return localActive || (remoteActive && nowNanos <= remoteDeadlineNanos);
    }

    private static long saturatedAdd(long left, long right) {
        try {
            return Math.addExact(left, right);
        } catch (ArithmeticException ignored) {
            return Long.MAX_VALUE;
        }
    }
}
