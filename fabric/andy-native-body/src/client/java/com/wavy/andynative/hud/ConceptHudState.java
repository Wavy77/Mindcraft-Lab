package com.wavy.andynative.hud;

public record ConceptHudState(double surface, double cave, double coverage, long receivedNanos, boolean available,
    double lavaPool, boolean lavaAvailable, long lavaExpiresNanos) {
    public ConceptHudState(double surface, double cave, double coverage, long receivedNanos, boolean available) {
        this(surface, cave, coverage, receivedNanos, available, 0, false, 0);
    }
    public static final ConceptHudState UNAVAILABLE = new ConceptHudState(0, 0, 0, 0, false);
    public boolean lavaFresh(long nowNanos) { return available && lavaAvailable && nowNanos <= lavaExpiresNanos; }
}
