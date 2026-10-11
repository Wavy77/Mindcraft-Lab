package com.wavy.andynative.search;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Shared lazy ten-patch pages over the bounded scan reservoir, before block truncation. */
public final class MiningPatchPage {
    public static final int SIZE = 10;
    private MiningPatchPage() {}

    public static List<BlockSearch.Candidate> select(List<BlockSearch.Candidate> reservoir, int page) {
        List<String> patches = reservoir.stream().map(MiningPatchPage::id).distinct().toList();
        int from = Math.min(patches.size(), Math.max(0, page) * SIZE);
        Set<String> selected = new LinkedHashSet<>(patches.subList(from, Math.min(patches.size(), from + SIZE)));
        return reservoir.stream().filter(candidate -> selected.contains(id(candidate)))
            .filter(candidate -> !"false".equals(candidate.metadata().get("patch_frontier")))
            .toList();
    }

    public static boolean hasNext(List<BlockSearch.Candidate> reservoir, int page) {
        return reservoir.stream().map(MiningPatchPage::id).distinct().count() > (page + 1L) * SIZE;
    }

    /** Return only one ranked patch. The page bounds cheap comparison; it is
     * never itself an A* goal region. */
    public static List<BlockSearch.Candidate> nextPatch(
        List<BlockSearch.Candidate> page,
        Set<String> attemptedPatchIds
    ) {
        String selected = page.stream().map(MiningPatchPage::id)
            .filter(id -> !attemptedPatchIds.contains(id)).findFirst().orElse("");
        if (selected.isEmpty()) return List.of();
        return page.stream().filter(candidate -> selected.equals(id(candidate))).toList();
    }

    public static String patchId(BlockSearch.Candidate candidate) {
        return id(candidate);
    }

    private static String id(BlockSearch.Candidate candidate) {
        return candidate.metadata().getOrDefault("patch_id", candidate.coord().toString());
    }
}
