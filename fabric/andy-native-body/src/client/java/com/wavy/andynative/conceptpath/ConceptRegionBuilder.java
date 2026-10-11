package com.wavy.andynative.conceptpath;

import java.util.ArrayList;
import java.util.List;

/** Coarse evidence regions, not claims of connectivity. Every skill edge still checks geometry. */
public final class ConceptRegionBuilder {
    public record Region(int id, ConceptProbe.Dominant concept, List<ConceptProbe.Sample> samples) {}
    private ConceptRegionBuilder() {}
    public static List<Region> group(List<ConceptProbe.Sample> samples) {
        List<List<ConceptProbe.Sample>> groups = new ArrayList<>();
        for (var sample : samples) {
            List<ConceptProbe.Sample> group = groups.stream().filter(g -> {
                var anchor = g.getFirst();
                return anchor.dominant() == sample.dominant() && anchor.difference(sample) <= .18
                    && g.stream().anyMatch(s -> s.position().getSquaredDistance(sample.position()) <= 12 * 12);
            }).findFirst().orElse(null);
            if (group == null) { group = new ArrayList<>(); groups.add(group); }
            group.add(sample);
        }
        List<Region> result = new ArrayList<>();
        for (int i = 0; i < groups.size(); i++) result.add(new Region(i,
            groups.get(i).getFirst().dominant(), List.copyOf(groups.get(i))));
        return List.copyOf(result);
    }
}
