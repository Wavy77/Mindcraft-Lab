package com.wavy.andynative.task;

import java.util.ArrayList;
import java.util.List;

/** Combines independent, positive observations of a successful bucket pickup. */
public final class BucketPickupEvidence {
    private BucketPickupEvidence() {
    }

    public static String evaluate(
        boolean interactionIssued,
        String expectedFluid,
        int filledBucketBefore,
        int filledBucketAfter,
        String heldItemBefore,
        String heldItemAfter,
        String currentTargetFluid
    ) {
        String fluid = stripNamespace(expectedFluid);
        if (!interactionIssued || fluid.isBlank()) return "";
        String expectedBucket = fluid + "_bucket";
        List<String> evidence = new ArrayList<>();
        if (filledBucketAfter > filledBucketBefore) {
            evidence.add("inventory_delta:" + expectedBucket);
        }
        if ("bucket".equals(stripNamespace(heldItemBefore))
            && expectedBucket.equals(stripNamespace(heldItemAfter))) {
            evidence.add("held_item_transition:" + expectedBucket);
        }
        if (!fluid.equals(stripNamespace(currentTargetFluid))) {
            evidence.add("source_removed:" + fluid);
        }
        return String.join(",", evidence);
    }

    private static String stripNamespace(String identifier) {
        if (identifier == null) return "";
        int separator = identifier.indexOf(':');
        return separator < 0 ? identifier : identifier.substring(separator + 1);
    }
}
