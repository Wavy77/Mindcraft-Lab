package com.wavy.andynative.task;

import static org.junit.jupiter.api.Assertions.*;
import com.wavy.andynative.control.*;
import com.wavy.andynative.motor.DigDownFunction;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import net.minecraft.util.math.BlockPos;
import org.junit.jupiter.api.Test;

final class StarterDigDownMotorTest {
    @Test void starterInvokesTheRealRawPrimitiveAndAddsNoSneakOrHitAcceptance() throws Exception {
        var primitive=new NativeDigDownTask();var signal=new AtomicBoolean(true);
        assertTrue(NativeStarterPackTask.beginDigDownMotor(primitive,signal::get));
        assertEquals("while_signal",primitive.status().get("mode").getAsString());
        var edits=NativeDigDownTask.class.getDeclaredField("plannedBreaks");edits.setAccessible(true);
        assertNull(edits.get(primitive),"Raw digdown must not add a route edit allowlist that rejects leaf litter");
        var execution=execution(primitive);
        var aligning=execution.tick(new DigDownFunction.Observation(70,false,false,4,0,4));
        assertFalse(NativeDigDownTask.motorInput(aligning,true).attack());
        var digging=NativeDigDownTask.motorInput(execution.tick(new DigDownFunction.Observation(70,true,false,4,0,0)),true);
        assertTrue(digging.attack());assertFalse(digging.sneak());assertFalse(digging.sprint());assertEquals(4,digging.hotbarSlot());
        NativeStarterPackTask.beginDigDownMotor(primitive,signal::get);
        assertSame(execution,execution(primitive),"Supervisor ticks must retain the primitive's held-attack latch");
        var correcting=NativeDigDownTask.motorInput(execution.tick(new DigDownFunction.Observation(70,false,false,5,0,2)),true);
        assertTrue(correcting.attack());assertFalse(correcting.sneak());assertEquals(5,correcting.hotbarSlot());
        signal.set(false);var stopped=execution.tick(new DigDownFunction.Observation(70,true,false,5,0,0));
        assertTrue(stopped.completed());assertFalse(NativeDigDownTask.motorInput(stopped,true).attack());
    }

    @Test void outerStoneConditionStopsThePrimitiveBeforeItMinesTheStone() {
        for(String stone:List.of("stone","deepslate","andesite","granite","diorite","tuff","calcite")) {
            var skill=new DigDownUntilStoneish(16);var port=new Port(skill);
            port.blocks.put(port.feet.down(),cell("dirt"));port.blocks.put(port.feet.down(2),cell(stone));
            skill.start(port.feet,0);skill.tick(port,1);
            assertEquals("running",port.motor.status().get("state").getAsString());
            assertEquals("while_signal",port.motor.status().get("mode").getAsString());
            BlockPos removed=port.feet.down();port.blocks.remove(removed);skill.tick(port,2);
            assertEquals("cancelled",port.motor.status().get("state").getAsString());
            port.feet=removed;skill.tick(port,3);skill.tick(port,4);
            assertEquals(DigDownUntilStoneish.Outcome.FOUND_STONE,skill.outcome());
            assertEquals(List.of(removed),port.attacked,"Stone is an outer success condition, never a mining target");
            assertEquals("cancelled",port.motor.status().get("state").getAsString());
        }
    }

    private static DigDownFunction.Execution execution(NativeDigDownTask motor) throws Exception {
        var field=NativeDigDownTask.class.getDeclaredField("execution");field.setAccessible(true);
        return (DigDownFunction.Execution)field.get(motor);
    }
    private static DigDownUntilStoneish.Cell cell(String block){return new DigDownUntilStoneish.Cell(block,false,true,true);}
    private static final class Port implements DigDownUntilStoneish.Port {
        final DigDownUntilStoneish skill;final NativeDigDownTask motor=new NativeDigDownTask();final MotorIntentBus bus=new MotorIntentBus();
        final Map<BlockPos,DigDownUntilStoneish.Cell> blocks=new HashMap<>();final List<BlockPos> attacked=new ArrayList<>();
        BlockPos feet=new BlockPos(4,70,8);
        Port(DigDownUntilStoneish skill){this.skill=skill;}
        public BlockPos feet(){return feet;}public boolean grounded(){return true;}public boolean immersed(){return false;}
        public boolean isAligned(BlockPos column){return true;}public boolean align(BlockPos column){return true;}
        public DigDownUntilStoneish.Cell observe(BlockPos p){return blocks.getOrDefault(p,new DigDownUntilStoneish.Cell("air",false,false,true));}
        public void attackDown(BlockPos p){attacked.add(p);NativeStarterPackTask.beginDigDownMotor(motor,()->skill.outcome()==DigDownUntilStoneish.Outcome.RUNNING&&skill.phase()==DigDownUntilStoneish.Phase.BREAK);}
        public boolean overlapsColumnEdge(BlockPos p){return false;}public void fixInitialFall(BlockPos p){}
        public void release(){motor.cancel(bus,"supervisor_stop");}
    }
}
