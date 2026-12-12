package com.wavy.andynative.conceptgrow;

import com.wavy.andynative.perception.ViewPose;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.BlockPos;

/** Single-view activations for a pinned hypothetical observer. */
public final class DiffuserNodeConcepts {
    public record Observation(double coverage, Map<String, Double> activations) {}

    private DiffuserNodeConcepts() {}

    public static Observation sample(MinecraftClient client, ViewPose pose, Set<BlockPos> removed, Set<BlockPos> placed) {
        var view = new MinecraftGrowWorld(client).observe(pose, removed, placed);
        var values = new LinkedHashMap<>(ConceptObservation.current(view, null).values());
        var features = view.getAsJsonObject("features");
        double coverage = view.get("coverage").getAsDouble();
        values.put("OPEN", coverage * (.7 * SpatialConcept.unit(features, "sky")
            + .3 * (1 - SpatialConcept.unit(features, "enclosure"))));
        values.put("UNCERTAINTY", 1 - coverage);
        values.put("TREE", SpatialConcept.named("TREE").activation(view.getAsJsonObject("features")));
        return new Observation(view.get("coverage").getAsDouble(), Map.copyOf(values));
    }
}
