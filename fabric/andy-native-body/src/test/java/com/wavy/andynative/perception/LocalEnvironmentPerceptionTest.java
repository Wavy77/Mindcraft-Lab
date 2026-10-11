package com.wavy.andynative.perception;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;

class LocalEnvironmentPerceptionTest {
    private static class Field implements LocalEnvironmentPerception.Field {
        int queries;
        boolean underground;
        boolean partial;
        boolean empty;
        public boolean loaded(int x, int z) { return !empty && (!partial || x == 0); }
        public boolean sky(int x, int y, int z) { assertTrue(loaded(x,z)); return !underground; }
        public int top(int x, int z) { assertTrue(loaded(x,z)); return underground ? 90 : 64; }
        public int material(int x, int y, int z) { assertTrue(loaded(x,z)); queries++; return underground ? 2 : 0; }
    }
    @Test void boundsSamplingAndMeasuresOpenTerrain() {
        Field field = new Field();
        var features = LocalEnvironmentPerception.measure(field, 0, 64, 0);
        assertEquals(1, features.get("coverage").getAsDouble());
        assertEquals(1, features.get("neighbor_sky").getAsDouble());
        assertEquals(1, features.get("terrain").getAsDouble());
        assertEquals(0, features.get("burial").getAsDouble());
        assertEquals(0, features.get("enclosure").getAsDouble());
        assertEquals(15, field.queries);
    }
    @Test void measuresGeologicalEnclosureAndRelativeBurial() {
        Field field = new Field(); field.underground = true;
        var features = LocalEnvironmentPerception.measure(field, 0, 64, 0);
        assertEquals(0, features.get("sky").getAsDouble());
        assertEquals(1, features.get("burial").getAsDouble());
        assertEquals(1, features.get("enclosure").getAsDouble());
        assertEquals(1, features.get("geology").getAsDouble());
        assertEquals(5, field.queries);
    }
    @Test void unloadedColumnsRemainUnknownAndNeverTriggerBlockReads() {
        Field field = new Field(); field.partial = true;
        var features = LocalEnvironmentPerception.measure(field, 0, 64, 0);
        assertEquals(1, features.get("neighbor_sky").getAsDouble());
        assertEquals(1.0 / 3, features.get("coverage").getAsDouble());
        assertEquals(9, field.queries);
        field.empty = true;
        features = LocalEnvironmentPerception.measure(field, 0, 64, 0);
        assertEquals(0, features.get("coverage").getAsDouble());
        assertFalse(features.has("sky"));
        assertFalse(features.has("terrain"));
        assertFalse(features.has("burial"));
    }
}
