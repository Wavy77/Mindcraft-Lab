package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import net.minecraft.util.math.BlockPos;
import com.wavy.andynative.perception.EyeRayPerceptionTest;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class LearnedArrivalTest {
    @Test void arrivalNeedsDistinctFreshSamplesForOneTarget() {
        var arrival = new LearnedArrival();
        arrival.target(new BlockPos(1, 64, 2), null);
        String binding = arrival.target().get("binding").getAsString();
        var first = reading(binding, 10, 1000, .60);
        arrival.accept(first);
        arrival.accept(first);
        assertFalse(arrival.reached(1100, .40));
        arrival.accept(reading(binding, 11, 1500, .39));
        assertFalse(arrival.reached(1500, .40));
        arrival.accept(reading(binding, 12, 2000, .42));
        assertFalse(arrival.reached(2000, .40));
        arrival.accept(reading(binding, 13, 2500, .60));
        assertTrue(arrival.reached(2500, .40));
        assertFalse(arrival.reached(2500, .50));
        assertFalse(arrival.reached(3501, .40));

        arrival.target(new BlockPos(2, 64, 2), null);
        arrival.accept(reading(binding, 14, 3000, .90));
        assertFalse(arrival.status(3000, .40).has("activation"));
        String next = arrival.target().get("binding").getAsString();
        arrival.accept(reading(next, 14, 3000, .90));
        arrival.accept(reading(next, 15, 3500, .90));
        assertTrue(arrival.reached(3500, .40));
        var unavailable = new JsonObject();
        unavailable.addProperty("binding", next);
        arrival.accept(unavailable);
        assertFalse(arrival.reached(3500, .40));
    }

    @Test void closeReportsTheActiveSourceUsedForArrival() {
        var observer = new EmbodiedConceptObserver();
        observer.treeSettings(new TreeHarvestSettings());
        observer.goal("TREE");
        var root = new BlockPos(1, 64, 2);
        observer.treeSearchTarget(root);
        observer.learnedArrivalActive(true);

        var view = ConceptFieldTest.view(2, 4, 0);
        view.addProperty("valid", true);
        var feet = ConceptGrowSearchTest.START;
        observer.observeEdge(EmbodiedConceptTest.edge(GrowEdge.Skill.RUN, feet, feet), EyeRayPerceptionTest.POSE, view, 1000);
        var target = observer.snapshot(1000).getAsJsonObject("learned_arrival_target");
        var binding = target.get("binding").getAsString();
        var publication = new JsonObject();
        publication.addProperty("context_id", 1);
        publication.add("learned_arrival", reading(binding, 1, 1000, .55));
        observer.acceptGraphletActivation(publication, 1);
        assertEquals(.55, observer.snapshot(1000).getAsJsonObject("values").get("CLOSE").getAsDouble());
        assertFalse(observer.reached(1000));
        publication.add("learned_arrival", reading(binding, 2, 1100, .57));
        observer.acceptGraphletActivation(publication, 1);
        assertTrue(observer.reached(1100));

        observer.learnedArrivalActive(false);
        assertEquals(.90, observer.arrivalThreshold(SpatialConcept.named("TREE")));
        assertNotEquals(.57, observer.snapshot(1100).getAsJsonObject("values").get("CLOSE").getAsDouble());
        assertFalse(observer.reached(1100));
    }

    private static JsonObject reading(String binding, long id, long at, double score) {
        var result = new JsonObject();
        result.addProperty("binding", binding);
        result.addProperty("sample_id", id);
        result.addProperty("observation_at_ms", at);
        result.addProperty("activation", score);
        result.addProperty("geometry", "matched_graph");
        return result;
    }
}
