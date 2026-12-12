package com.wavy.andynative.motor;

/** Bounded route adapter around the existing towerUp muscle; observed landing certifies height. */
public final class PlannedTowerUp {
    private final TowerUpFunction.Execution execution;
    private final int startY;
    private final long started;
    public PlannedTowerUp(int startY, int endY, long now) {
        this.startY = startY; this.started = now;
        execution = TowerUpFunction.towerUp(startY, endY).begin();
    }
    public record Observation(int feetY, boolean landedOnTargetSupport, boolean placementRay,
                              double mouseDx, double mouseDy, long now) {}
    public record Decision(boolean jump, boolean use, double mouseDx, double mouseDy,
                           boolean completed, boolean fallback, String detail) {}
    public Decision tick(Observation o) {
        if (!o.landedOnTargetSupport() && o.now() - started >= 4_000_000_000L) {
            execution.cancel(); return new Decision(false, false, 0, 0, false, true, "primitive_tower_timeout");
        }
        var d = execution.tick(new TowerUpFunction.Observation(o.landedOnTargetSupport() ? o.feetY() : startY,
            o.placementRay(), false, o.mouseDx(), o.mouseDy()));
        return new Decision(d.jump(), d.use() && o.placementRay(), d.mouseDx(), d.mouseDy(), d.completed(), false, d.detail());
    }
    public void cancel() { execution.cancel(); }
}
