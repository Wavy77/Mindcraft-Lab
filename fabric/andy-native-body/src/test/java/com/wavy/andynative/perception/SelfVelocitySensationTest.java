package com.wavy.andynative.perception;
import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
final class SelfVelocitySensationTest {
    @Test void boostedDeliveryDoesNotInventPhysicsEvidenceAndRestoresDefaultRate() {
        try (var s = new SelfVelocitySensation(o -> {})) {
            s.observe(1, true, false, .2); s.boost(true);
            var o = s.snapshot(); assertEquals(60, o.get("delivery_hz").getAsInt());
            assertEquals("rising", o.get("phase").getAsString());
            assertFalse(s.snapshot().get("fresh_source_tick").getAsBoolean());
            assertFalse(o.has("velocity_y")); s.boost(false);
            assertEquals(20, s.snapshot().get("delivery_hz").getAsInt());
        }
    }
    @Test void classifiesGroundApexFallAndMissingState() {
        assertEquals(SelfVelocitySensation.Phase.GROUNDED, SelfVelocitySensation.classify(true, true, 0));
        assertEquals(SelfVelocitySensation.Phase.APEX, SelfVelocitySensation.classify(true, false, .01));
        assertEquals(SelfVelocitySensation.Phase.FALLING, SelfVelocitySensation.classify(true, false, -.1));
        assertEquals(SelfVelocitySensation.Phase.UNAVAILABLE, SelfVelocitySensation.classify(false, false, 0));
    }
}
