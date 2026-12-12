package com.wavy.andynative.search;

import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import net.minecraft.util.math.*;
import org.junit.jupiter.api.Test;

final class SectionResourceSearchTest {
    static final BlockPos ORIGIN=new BlockPos(8,72,8);
    static final BlockSearch.Target LOG=BlockSearch.Target.of("any_log",Set.of());
    static class World implements BlockSearch.WorldView {
        final Map<BlockPos,String> blocks=new HashMap<>();int reads,palettes;boolean sections=true;
        public boolean isLoaded(BlockPos p){return true;}
        public boolean sectionSearchAvailable(){return sections;}
        public boolean mayContain(BlockPos origin,BlockSearch.Target target){
            palettes++;return blocks.entrySet().stream().anyMatch(e->e.getKey().getX()>>4==origin.getX()>>4
                &&e.getKey().getY()>>4==origin.getY()>>4&&e.getKey().getZ()>>4==origin.getZ()>>4);
        }
        public BlockSearch.Observation observe(BlockPos p){reads++;String name=blocks.getOrDefault(p,"air");
            return new BlockSearch.Observation(p,name,name.endsWith("_log"),"","",false,0,1,5,0,0);}
    }
    static BlockSearch.Result finish(BlockSearchEngine.Job job){BlockSearch.Result result=null;for(int i=0;i<2000&&result==null;i++)result=job.step();return Objects.requireNonNull(result);}
    @Test void paletteSkippingPreservesExhaustiveResultsWithFarFewerBlockReads() {
        var fast=new World();var slow=new World();slow.sections=false;
        for(var w:List.of(fast,slow)){w.blocks.put(ORIGIN,"oak_log");w.blocks.put(ORIGIN.up(),"oak_log");w.blocks.put(ORIGIN.east(30),"birch_log");}
        var opts=BlockSearch.Options.defaults().withLimit(60);
        var a=finish(new BlockSearchEngine.Job(LOG,new BlockSearch.Context(fast,ORIGIN),opts));
        var b=finish(new BlockSearchEngine.Job(LOG,new BlockSearch.Context(slow,ORIGIN),opts));
        assertEquals(b.candidates(),a.candidates());assertEquals(b.patches(),a.patches());
        assertTrue(fast.reads<slow.reads/10,"skip empty/irrelevant sections rather than reading every block");
        System.out.println("SECTION_SEARCH_COMPARISON full_reads="+slow.reads+" section_reads="+fast.reads+" palette_checks="+fast.palettes+" full_ticks="+b.ticks()+" section_ticks="+a.ticks());
    }
    @Test void regionalSearchStopsAtFirstConnectedPatchAndCannotEscapeHintBounds() {
        var w=new World();w.blocks.put(new BlockPos(8,70,8),"oak_log");w.blocks.put(new BlockPos(8,71,8),"oak_log");
        w.blocks.put(new BlockPos(12,70,8),"birch_log");w.blocks.put(new BlockPos(8,69,8),"oak_log");
        var bounds=new BlockBox(6,70,6,14,74,14);
        var result=finish(new BlockSearchEngine.Job(LOG,new BlockSearch.Context(w,ORIGIN),BlockSearch.Options.defaults(),bounds));
        assertEquals(2,result.rawCount());assertTrue(result.candidates().stream().allMatch(c->c.blockName().equals("oak_log")&&bounds.contains(c.coord())));
        assertTrue(result.candidates().stream().anyMatch(c->c.reasons().contains("vertical_stack")));
        assertEquals(1,result.patches().size());assertTrue(w.reads<100);
    }
    @Test void tinyBudgetResumesWithinTheSameSectionWithoutDuplicatedCandidates() {
        var w=new World();w.blocks.put(ORIGIN,"oak_log");w.blocks.put(ORIGIN.up(),"oak_log");
        var opts=new BlockSearch.Options(12,10,7,128,BlockSearch.Weights.defaults());
        var job=new BlockSearchEngine.Job(LOG,new BlockSearch.Context(w,ORIGIN),opts,new BlockBox(0,64,0,15,79,15));
        var result=finish(job);assertEquals(2,result.candidates().size());assertEquals(2,result.rawCount());
        assertTrue(result.ticks()>2);assertEquals(result.candidates().size(),result.candidates().stream().map(BlockSearch.Candidate::coord).distinct().count());
    }
    @Test void emptyHintCompletesWithoutFallingBackToTheWholeSphere() {
        var w=new World();w.blocks.put(ORIGIN.east(30),"oak_log");
        var result=finish(new BlockSearchEngine.Job(LOG,new BlockSearch.Context(w,ORIGIN),BlockSearch.Options.defaults(),new BlockBox(0,64,0,15,79,15)));
        assertEquals("not_found_local",result.status());assertEquals(0,w.reads);
    }
}
