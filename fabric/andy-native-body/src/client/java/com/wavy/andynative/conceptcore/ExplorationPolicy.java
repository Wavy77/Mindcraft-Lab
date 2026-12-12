package com.wavy.andynative.conceptcore;

import java.util.Comparator;
import java.util.List;
import java.util.Random;

/** The shared OFF -> scan -> follow improvement / random walk decision, without a world or sensor. */
public final class ExplorationPolicy {
    public static final double OFF_TRIGGER = .65;
    public static final double MIN_OFF_DROP = .03;
    public static final double MIN_ACTIVATION = .005;
    public static final double INSTRUCTION_THRESHOLD = .5;
    public static final double STALL_SECONDS = 4;
    public record Direction(int id,double off,double activation,boolean traversable,int visits,double turn) {}
    public record Instruction(String concept,double activation) {
        public boolean active(){return concept!=null&&!concept.isBlank()&&Double.isFinite(activation)&&activation>=INSTRUCTION_THRESHOLD;}
    }
    public enum Mode { INSTRUCTION, SCAN, FOLLOW, RANDOM, BLOCKED }
    public record Decision(Mode mode,Direction direction,String reason) {}

    public static boolean shouldScan(double off,double previousOff,double stalledSeconds,
            boolean forwardSafe,Instruction instruction) {
        if(instruction!=null&&instruction.active())return false;
        return !forwardSafe || off>=OFF_TRIGGER || off-previousOff>=MIN_OFF_DROP || stalledSeconds>=STALL_SECONDS;
    }
    public static Decision decide(double baselineOff,Instruction instruction,List<Direction> observed,
            boolean scanned,Random random) {
        if(instruction!=null&&instruction.active())return new Decision(Mode.INSTRUCTION,null,"active instruction: "+instruction.concept());
        if(!scanned)return new Decision(Mode.SCAN,null,"turn the vision field before choosing an exploratory step");
        var safe=observed.stream().filter(d->d.traversable()&&Double.isFinite(d.off())&&Double.isFinite(d.activation())).toList();
        var improving=safe.stream().filter(d->d.activation()>=MIN_ACTIVATION&&baselineOff-d.off()+1e-9>=MIN_OFF_DROP)
            .min(Comparator.comparingDouble(Direction::off).thenComparingInt(Direction::visits).thenComparingDouble(Direction::turn));
        if(improving.isPresent())return new Decision(Mode.FOLLOW,improving.get(),"visible concept activation reduced OFF");
        if(safe.isEmpty())return new Decision(Mode.BLOCKED,null,"no safe local walking direction");
        int least=safe.stream().mapToInt(Direction::visits).min().orElseThrow();
        var choices=safe.stream().filter(d->d.visits()==least).toList();
        return new Decision(Mode.RANDOM,choices.get(random.nextInt(choices.size())),"no observed OFF improvement; seeded random step among least-visited safe neighbors");
    }
    private ExplorationPolicy() {}
}
