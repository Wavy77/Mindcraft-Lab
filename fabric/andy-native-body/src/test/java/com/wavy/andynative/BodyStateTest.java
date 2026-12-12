package com.wavy.andynative;

import net.minecraft.entity.EntityPose;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class BodyStateTest {
    @Test void mapsActualPostureAndDistinguishesCrawlingFromSwimming() {
        assertEquals("stand", BodyState.sensoryPose(EntityPose.STANDING, false));
        assertEquals("sneak", BodyState.sensoryPose(EntityPose.CROUCHING, false));
        assertEquals("crawl", BodyState.sensoryPose(EntityPose.SWIMMING, true));
        assertNull(BodyState.sensoryPose(EntityPose.SWIMMING, false));
        assertNull(BodyState.sensoryPose(EntityPose.SLEEPING, false));
    }
}
