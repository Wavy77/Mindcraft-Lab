package com.wavy.andynative.task;

import net.minecraft.world.RaycastContext;

/** Selects the world geometry that may satisfy a symbolic interaction ray. */
public enum InteractionRayPolicy {
    /** Ordinary left/right-click targeting: fluids do not hide solid blocks. */
    BLOCK(RaycastContext.FluidHandling.NONE, true),
    /** Bucket pickup targeting: only a still source fluid may satisfy the ray. */
    SOURCE_FLUID(RaycastContext.FluidHandling.SOURCE_ONLY, false);

    private final RaycastContext.FluidHandling fluidHandling;
    private final boolean permitsObstructionClearing;

    InteractionRayPolicy(
        RaycastContext.FluidHandling fluidHandling,
        boolean permitsObstructionClearing
    ) {
        this.fluidHandling = fluidHandling;
        this.permitsObstructionClearing = permitsObstructionClearing;
    }

    public RaycastContext.FluidHandling fluidHandling() {
        return fluidHandling;
    }

    public boolean permitsObstructionClearing() {
        return permitsObstructionClearing;
    }

    public String protocolName() {
        return this == SOURCE_FLUID ? "source_fluid" : "block";
    }
}
