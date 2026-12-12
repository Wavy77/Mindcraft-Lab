package com.wavy.andynative.planner;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import net.minecraft.util.math.BlockPos;

/** Shared chain knowledge. Future writes are intentions, not coordinate prohibitions.
 * Route branches price hypothetical repairs without mutating this execution ledger. */
public final class ConstructionRequirements {
    public record Cell(String block, boolean support, boolean replaceable) {
        public Cell { block=normalize(block); }
    }
    public record Requirement(BlockPos position, String block, boolean supportOnly, String producer) {
        public boolean satisfied(Cell cell) {
            return cell!=null && (supportOnly ? cell.support() : block.equals(cell.block()));
        }
        public JsonObject json() {
            var result=new JsonObject(); result.addProperty("x",position.getX());
            result.addProperty("y",position.getY()); result.addProperty("z",position.getZ());
            result.addProperty("block",block); result.addProperty("support_only",supportOnly);
            result.addProperty("repair_item",supportOnly ? "scaffold" : Set.of("water","lava").contains(block) ? block+"_bucket" : block);
            result.addProperty("producer",producer); return result;
        }
    }
    private final Map<BlockPos,Requirement> established=new LinkedHashMap<>();
    private final Map<BlockPos,Requirement> naturalSupports=new LinkedHashMap<>();
    private final Map<String,Set<BlockPos>> dependencies=new LinkedHashMap<>();
    private final Map<String,JsonObject> futureWrites=new LinkedHashMap<>();
    private final Set<BlockPos> planned=new LinkedHashSet<>(), disturbed=new LinkedHashSet<>();
    private final Set<String> completed=new LinkedHashSet<>();
    private final Set<String> originalActions=new LinkedHashSet<>(), addedActions=new LinkedHashSet<>();
    private long revision;
    private boolean initialized;

    public void reset() {
        established.clear(); naturalSupports.clear(); dependencies.clear(); futureWrites.clear(); planned.clear();
        disturbed.clear(); completed.clear(); originalActions.clear(); addedActions.clear(); initialized=false; revision++;
    }
    public long revision() { return revision; }
    public static String id(JsonObject action) { return text(action,"id","action@"+action.hashCode()); }
    public static BlockPos coordinate(JsonObject fields,String name) {
        if(fields==null || !fields.has(name) || !fields.get(name).isJsonObject()) return null;
        var p=fields.getAsJsonObject(name);
        return p.has("x") && p.has("y") && p.has("z")
            ? new BlockPos(p.get("x").getAsInt(),p.get("y").getAsInt(),p.get("z").getAsInt()) : null;
    }
    public static BlockPos outcome(JsonObject action) {
        var fields=action.getAsJsonObject("fields");
        var p=coordinate(fields,"result_coord"); return p==null ? coordinate(fields,"target_coord") : p;
    }
    private static boolean writes(JsonObject action) {
        return Set.of("place_block","place_fluid","break_block","use_bucket","use_item_on_block")
            .contains(text(action,"type",""));
    }
    public boolean isAddedAction(JsonObject action) {
        var fields=action.getAsJsonObject("fields");
        return flag(fields,"replay_added") || flag(fields,"replay_recovery")
            || addedActions.contains(id(action)) || initialized && !originalActions.contains(id(action));
    }
    /** Register provenance at the insertion point, before an added action executes. */
    public void registerAdded(JsonObject action,String reason) {
        var fields=action.getAsJsonObject("fields");
        fields.addProperty("replay_added",true); fields.addProperty("replay_added_reason",reason);
        addedActions.add(id(action)); revision++;
    }
    /** Capture existing supports before navigation can disturb them. A preceding planned
     * producer supplies that dependency instead of freezing the natural block currently there. */
    public void initialize(JsonArray actions,Function<BlockPos,Cell> read) {
        if(initialized) return;
        var precedingWrites=new LinkedHashSet<BlockPos>();
        for(var element:actions) {
            var action=element.getAsJsonObject(); var fields=action.getAsJsonObject("fields");
            (isAddedAction(action) ? addedActions : originalActions).add(id(action));
            var reads=dependencies.computeIfAbsent(id(action),key -> new LinkedHashSet<>());
            for(String name:List.of("clicked_block","standing_on")) {
                var p=coordinate(fields,name);
                if(p==null || p.equals(outcome(action))) continue;
                reads.add(p);
                if(!precedingWrites.contains(p)) captureSupport(p,read);
            }
            var target=outcome(action);
            if(target!=null && writes(action)) {
                planned.add(target); precedingWrites.add(target);
                var intent=new JsonObject(); intent.addProperty("action",id(action));
                intent.addProperty("type",text(action,"type",""));
                intent.add("coordinate",action.getAsJsonObject("fields").get("result_coord"));
                intent.addProperty("expected_block",text(fields,"result_block",text(action,"type","").equals("break_block") ? "air" : "observe_result"));
                intent.addProperty("predicate",text(fields,"result_predicate","")); futureWrites.put(id(action),intent);
            }
        }
        initialized=true; revision++;
    }
    private void captureSupport(BlockPos p,Function<BlockPos,Cell> read) {
        var cell=read.apply(p);
        if(cell!=null && cell.support()) naturalSupports.putIfAbsent(p,
            new Requirement(p.toImmutable(),"",true,"observed_support"));
    }
    /** The selected viewpoint adds its actual support, including recorded ledge poses. */
    public void requireSupport(JsonObject action,BlockPos support,Function<BlockPos,Cell> read) {
        if(dependencies.computeIfAbsent(id(action),key -> new LinkedHashSet<>()).add(support.toImmutable())) revision++;
        if(!established.containsKey(support)) captureSupport(support,read);
    }
    public void observe(Function<BlockPos,Cell> read) {
        var next=new LinkedHashSet<BlockPos>();
        for(var need:requirements().values()) if(!need.satisfied(read.apply(need.position()))) next.add(need.position());
        if(!disturbed.equals(next)) { disturbed.clear(); disturbed.addAll(next); revision++; }
    }
    private Map<BlockPos,Requirement> requirements() {
        var all=new LinkedHashMap<BlockPos,Requirement>();
        for(var entry:dependencies.entrySet()) if(!completed.contains(entry.getKey()))
            for(var p:entry.getValue()) if(naturalSupports.containsKey(p)) all.put(p,naturalSupports.get(p));
        all.putAll(established); return all;
    }
    public void skipped(JsonObject action) { completed.add(id(action)); revision++; }
    public void completed(JsonObject action,Function<BlockPos,Cell> read) {
        completed.add(id(action));
        var fields=action.getAsJsonObject("fields");
        boolean added=isAddedAction(action);
        if(added) addedActions.add(id(action));
        boolean removal=Set.of("break_block","use_bucket").contains(text(action,"type",""));
        // Added clearance is temporary; an original removal deliberately retires the old output.
        if(fields!=null && (fields.has("restores_requirement") || added && removal)) {
            observe(read); revision++; return;
        }
        var p=outcome(action);
        if(p!=null && writes(action)) {
            established.remove(p); naturalSupports.remove(p); disturbed.remove(p);
            // Pickup can succeed before residual fluid disappears. Never preserve that residue.
            var cell=removal ? null : read.apply(p);
            if(cell!=null && !cell.block().equals("air") && !cell.block().equals("cave_air") && !cell.block().equals("void_air")) {
                boolean functional="scaffold_requirement".equals(text(fields,"result_predicate",""));
                established.put(p,new Requirement(p,cell.block(),functional,id(action)));
            }
        }
        revision++;
    }
    /** Dependencies are repaired immediately before their next consumer. Completed outputs
     * also remain program postconditions until a later successful write supersedes them. */
    public List<Requirement> repairsBefore(JsonObject action,Function<BlockPos,Cell> read) {
        observe(read);
        var due=new LinkedHashSet<BlockPos>();
        if(action==null) due.addAll(established.keySet());
        else {
            due.addAll(dependencies.getOrDefault(id(action),Set.of()));
            if(writes(action)) due.remove(outcome(action));
        }
        var all=requirements(); var repairs=new ArrayList<Requirement>();
        for(var p:due) if(disturbed.contains(p) && all.containsKey(p)) repairs.add(all.get(p));
        return List.copyOf(repairs);
    }
    public double restorationCost(BlockPos p) {
        // One physical placement liability, charged once for each uniquely removed cell.
        return requirements().containsKey(p) ? 1 : 0;
    }
    public JsonArray predictedRepairs(Set<BlockPos> removed) {
        var result=new JsonArray(); var all=requirements();
        for(var p:removed.stream().sorted(java.util.Comparator.comparing(BlockPos::toShortString)).toList())
            if(all.containsKey(p)) result.add(all.get(p).json());
        return result;
    }
    public JsonObject status() {
        var result=new JsonObject(); result.addProperty("revision",revision);
        result.addProperty("original_actions",originalActions.size()); result.addProperty("added_actions",addedActions.size());
        result.addProperty("future_write_coordinates",planned.size()); result.addProperty("established",established.size());
        result.addProperty("observed_supports",naturalSupports.size()); result.addProperty("disturbed",disturbed.size());
        var debts=new JsonArray(); var all=requirements();
        for(var p:disturbed) if(all.containsKey(p)) debts.add(all.get(p).json());
        result.add("restoration_obligations",debts);
        var future=new JsonArray(); futureWrites.forEach((id,intent) -> { if(!completed.contains(id)) future.add(intent.deepCopy()); });
        result.add("future_writes",future); return result;
    }
    private static String normalize(String block) { return block==null ? "" : block.replace("minecraft:",""); }
    private static boolean flag(JsonObject object,String key) {
        return object!=null && object.has(key) && object.get(key).isJsonPrimitive() && object.get(key).getAsBoolean();
    }
    private static String text(JsonObject object,String key,String fallback) {
        return object!=null && object.has(key) && object.get(key).isJsonPrimitive() ? object.get(key).getAsString() : fallback;
    }
}
