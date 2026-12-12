package com.wavy.andynative.conceptpath;

import com.google.gson.JsonObject;
import net.minecraft.util.math.BlockPos;

/** Hypothetical, unsmoothed activations; coefficients match the existing JS concept scorers. */
public final class ConceptProbe {
    public enum Dominant { SURFACE, CAVE, TRANSITION, UNKNOWN }
    public record Sample(BlockPos position, double surface, double cave, double confidence) {
        public Sample { position = position.toImmutable(); }
        public Dominant dominant() {
            if (confidence < 0.6) return Dominant.UNKNOWN;
            if (surface >= 0.55 && surface - cave >= 0.15) return Dominant.SURFACE;
            if (cave >= 0.45 && cave - surface >= 0.15) return Dominant.CAVE;
            return Dominant.TRANSITION;
        }
        public double difference(Sample other) {
            return Math.max(Math.abs(surface - other.surface), Math.abs(cave - other.cave));
        }
        public JsonObject toJson() {
            JsonObject json = ConceptPlan.coord(position);
            json.addProperty("SURFACE", surface); json.addProperty("CAVE", cave);
            json.addProperty("confidence", confidence); json.addProperty("concept", dominant().name());
            return json;
        }
    }
    private ConceptProbe() {}

    public static Sample at(ConceptWorld world, BlockPos p) {
        if (!world.known(p)) return new Sample(p, 0, 0, 0);
        return score(p, world.features(p));
    }
    public static Sample score(BlockPos p, JsonObject features) {
        double sky = value(features, "sky"), burial = value(features, "burial");
        double nearby=value(features,"neighbor_sky");
        double canopy=Math.min(value(features,"canopy"),1-Math.max(sky,nearby));
        double surfaceEvidence = .3 * sky + .4 * nearby + .7 * canopy + .3 * value(features, "terrain");
        double surface = clamp(surfaceEvidence * (1 - .85 * burial) - .4 * value(features, "submerged"));
        double caveEvidence = value(features, "enclosure") * (.65 * burial + .35 * value(features, "geology"));
        double cave = clamp(caveEvidence * (1 - .8 * sky));
        return new Sample(p, surface, cave, value(features, "coverage"));
    }
    private static double value(JsonObject features, String name) {
        return features.has(name) ? clamp(features.get(name).getAsDouble()) : 0;
    }
    private static double clamp(double v) { return Double.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0; }
}
