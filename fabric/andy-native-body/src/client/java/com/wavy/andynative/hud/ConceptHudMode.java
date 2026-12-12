package com.wavy.andynative.hud;

import java.util.Locale;

/** One remappable key cycles the full catalog, ranked compact view, and hidden state. */
public enum ConceptHudMode {
    OFF, ALL, TOP_FOUR;

    public ConceptHudMode next() {
        return switch (this) { case OFF -> ALL; case ALL -> TOP_FOUR; case TOP_FOUR -> OFF; };
    }
    public String id() { return name().toLowerCase(Locale.ROOT); }
    public String translationKey() { return "andy_native_body.concept_hud." + id(); }
    public static ConceptHudMode restore(String stored, boolean legacyVisible) {
        if (stored != null) for (var mode : values()) if (mode.id().equals(stored)) return mode;
        return legacyVisible ? ALL : OFF;
    }
}
