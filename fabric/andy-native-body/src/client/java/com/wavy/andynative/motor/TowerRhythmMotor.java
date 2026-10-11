package com.wavy.andynative.motor;

/** World-blind pulse muscle: SPACE, gap, RMB, gap. No velocity or world queries. */
public final class TowerRhythmMotor {
    public enum Phase { JUMP, BEFORE_USE, USE, BEFORE_JUMP, RELEASED }
    public record Rhythm(int jumpTicks, int delayTicks, int useTicks, int restTicks) {
        public Rhythm {
            if (jumpTicks < 1 || jumpTicks > 12 || delayTicks < 1 || delayTicks > 12
                || useTicks < 1 || useTicks > 6 || restTicks < 1 || restTicks > 16) {
                throw new IllegalArgumentException("rhythm durations outside tick search range");
            }
        }
        public int periodTicks() { return jumpTicks + delayTicks + useTicks + restTicks; }
    }
    public record Decision(boolean jump, boolean use, Phase phase, boolean cycleCompleted) {}
    private Rhythm rhythm;
    private int tick;
    private boolean released;

    public TowerRhythmMotor(Rhythm rhythm) { this.rhythm = java.util.Objects.requireNonNull(rhythm); }
    public Decision tick() {
        if (released) return new Decision(false, false, Phase.RELEASED, false);
        Phase phase = tick < rhythm.jumpTicks() ? Phase.JUMP
            : tick < rhythm.jumpTicks() + rhythm.delayTicks() ? Phase.BEFORE_USE
            : tick < rhythm.jumpTicks() + rhythm.delayTicks() + rhythm.useTicks() ? Phase.USE
            : Phase.BEFORE_JUMP;
        boolean completed = ++tick == rhythm.periodTicks();
        if (completed) tick = 0;
        return new Decision(phase == Phase.JUMP, phase == Phase.USE, phase, completed);
    }
    /** Rhythm changes are legal only between complete trials/cycles. */
    public void setRhythm(Rhythm value) {
        if (tick != 0) throw new IllegalStateException("cannot change rhythm mid-cycle");
        rhythm = java.util.Objects.requireNonNull(value);
    }
    public void resetCycle() { tick = 0; }
    public void release() { released = true; tick = 0; }
}
