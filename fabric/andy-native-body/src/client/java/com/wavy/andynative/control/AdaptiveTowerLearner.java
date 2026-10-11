package com.wavy.andynative.control;

import com.google.gson.JsonObject;
import com.wavy.andynative.motor.TowerRhythmMotor;
import com.wavy.andynative.motor.TowerRhythmMotor.Rhythm;
import com.wavy.andynative.perception.SelfVelocitySensation;
import com.wavy.andynative.perception.SelfVelocitySensation.Phase;
import com.wavy.andynative.record.LearningTrace;
import java.util.SplittableRandom;
import java.util.EnumSet;
import java.util.random.RandomGenerator;

/** Phase-directed one-tick corrections, never reward/ranking-based search. Session-local. */
public final class AdaptiveTowerLearner {
    public enum Mode { EXPLORING, LOCKED }
    public record Feedback(double feetY, Phase motion, boolean grounded, double supportY) {
        public Feedback {
            java.util.Objects.requireNonNull(motion);
            if (!Double.isFinite(feetY) || !Double.isFinite(supportY))
                throw new IllegalArgumentException("feedback must be finite");
        }
        /** Boundary adapter for numerical physics/simulation sources; the learner sees a phase only. */
        public Feedback(double feetY, double velocityY, boolean grounded, double supportY) {
            this(feetY, sensation(grounded, velocityY), grounded, supportY);
        }
        private static Phase sensation(boolean grounded, double velocityY) {
            if (!Double.isFinite(velocityY)) throw new IllegalArgumentException("velocity must be finite");
            return SelfVelocitySensation.classify(true, grounded, velocityY);
        }
    }
    public record Status(Mode mode, Rhythm rhythm, int trials, int stableCycles, int badCycles,
                         int revision, Phase motion, String correction, int cycleTick) {}
    private final RandomGenerator random;
    private final LearningTrace trace;
    private Rhythm rhythm;
    private Mode mode = Mode.EXPLORING;
    private Phase motion = Phase.STATIONARY, usePhase;
    private final EnumSet<Phase> usePhases = EnumSet.noneOf(Phase.class);
    private String correction = "initial_random_rhythm";
    private boolean started, jumpBeforeLanding, rose;
    private double startSupport;
    private int ticks, trials, stable, bad, revision, useTick = -1, apexTick = -1;
    public AdaptiveTowerLearner() { this(new SplittableRandom()); }
    public AdaptiveTowerLearner(RandomGenerator random) { this(random, LearningTrace.NONE); }
    public AdaptiveTowerLearner(RandomGenerator random, LearningTrace trace) {
        this.random = random; this.trace = trace;
        rhythm = new Rhythm(random.nextInt(1, 13), random.nextInt(1, 13), random.nextInt(1, 7), random.nextInt(1, 17));
    }
    public Rhythm rhythm() { return rhythm; }
    public void observe(Feedback f) {
        if (!started) {
            started = true; startSupport = f.supportY(); jumpBeforeLanding = !f.grounded();
            JsonObject p = context(); p.add("applied_rhythm", json(rhythm)); trace.event("cycle_started", p);
        }
        ticks++; Phase previous = motion; motion = f.motion();
        if (motion == Phase.RISING) rose = true;
        if (rose && apexTick < 0 && (motion == Phase.APEX || motion == Phase.FALLING)) apexTick = ticks;
        if (previous != motion) {
            JsonObject p = context(); p.addProperty("phase", motion.name()); trace.event("phase_transition", p);
        }
    }
    public void actionIssued(TowerRhythmMotor.Decision d) {
        if (d.use()) usePhases.add(motion);
        if (d.use() && useTick < 0) { useTick = ticks; usePhase = motion; }
    }
    public void endCycle(Feedback f) {
        if (!started) throw new IllegalStateException("observe before ending cycle");
        boolean advanced = f.supportY() > startSupport + .25;
        JsonObject evidence = context(); evidence.add("applied_rhythm", json(rhythm));
        evidence.addProperty("support_advanced", advanced); evidence.addProperty("jump_before_landing", jumpBeforeLanding);
        evidence.addProperty("use_phase", usePhase == null ? "none" : usePhase.name());
        evidence.addProperty("use_tick", useTick); evidence.addProperty("apex_tick", apexTick);
        evidence.addProperty("use_phases", usePhases.toString());
        evidence.addProperty("support_start", startSupport); evidence.addProperty("support_end", f.supportY());
        trace.event("cycle_completed", evidence); trials++;
        if (advanced) {
            stable++; bad = 0; correction = "support_advanced_keep_rhythm";
            if (stable >= 3) setMode(Mode.LOCKED);
        } else {
            stable = 0; bad++;
            if (mode != Mode.LOCKED || bad >= 2) {
                setMode(Mode.EXPLORING);
                if (jumpBeforeLanding) adjust(3, 1, "jump_before_landing_extend_rest");
                else if (rose && usePhases.size() == 1 && usePhase == Phase.RISING)
                    adjust(1, 1, "use_while_rising_try_later");
                else if (rose && useTick >= 0 && apexTick >= 0 && useTick >= apexTick) {
                    if (rhythm.delayTicks() > 1) adjust(1, -1, "use_after_apex_try_earlier");
                    else if (rhythm.jumpTicks() > 1) adjust(0, -1, "use_after_apex_shorten_jump_pulse");
                    else explore();
                } else explore();
            } else correction = "locked_wait_for_confirmation";
        }
        clear();
    }
    private void explore() { adjust(random.nextInt(4), random.nextBoolean() ? 1 : -1, "ambiguous_small_random_step"); }
    private void adjust(int field, int direction, String reason) {
        int[] v = {rhythm.jumpTicks(), rhythm.delayTicks(), rhythm.useTicks(), rhythm.restTicks()};
        int[] max = {12, 12, 6, 16};
        if (v[field] + direction < 1 || v[field] + direction > max[field]) {
            field = random.nextInt(4); direction = random.nextBoolean() ? 1 : -1; reason = "ambiguous_at_limit_small_random_step";
            if (v[field] + direction < 1 || v[field] + direction > max[field]) direction = -direction;
        }
        Rhythm old = rhythm; v[field] += direction; rhythm = new Rhythm(v[0], v[1], v[2], v[3]); revision++;
        correction = reason; JsonObject p = context(); p.addProperty("reason", reason);
        p.addProperty("changed_parameter", new String[]{"jump_ticks", "delay_ticks", "use_ticks", "rest_ticks"}[field]);
        p.addProperty("step_ticks", direction); p.add("old", json(old)); p.add("new", json(rhythm));
        p.addProperty("effective_cycle", trials + 1); trace.event("timing_adjusted", p);
    }
    private void setMode(Mode next) {
        if (mode == next) return;
        mode = next; JsonObject p = context(); p.addProperty("mode", mode.name()); trace.event("mode_changed", p);
    }
    public void pause() {
        if (started) { trace.event("cycle_discarded", context()); stable = 0; }
        clear();
    }
    public Status status() { return new Status(mode, rhythm, trials, stable, bad, revision, motion, correction, ticks); }
    private JsonObject context() {
        JsonObject p = new JsonObject(); p.addProperty("cycle", trials + 1); p.addProperty("cycle_tick", ticks);
        p.addProperty("policy_revision", revision); p.addProperty("stable_cycles", stable);
        p.addProperty("bad_cycles", bad); return p;
    }
    public static JsonObject json(Rhythm r) {
        JsonObject o = new JsonObject(); o.addProperty("jump_ticks", r.jumpTicks()); o.addProperty("delay_ticks", r.delayTicks());
        o.addProperty("use_ticks", r.useTicks()); o.addProperty("rest_ticks", r.restTicks()); o.addProperty("period_ticks", r.periodTicks()); return o;
    }
    private void clear() { started = rose = jumpBeforeLanding = false; ticks = 0; useTick = apexTick = -1; usePhase = null; usePhases.clear(); }
}
