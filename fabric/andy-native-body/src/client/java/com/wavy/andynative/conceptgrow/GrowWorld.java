package com.wavy.andynative.conceptgrow;

import com.google.gson.JsonObject;
import com.wavy.andynative.conceptpath.ConceptWorld;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import net.minecraft.util.math.BlockPos;

/** Request-local observation reuse; caller discards it when terrain evidence changes. */
final class GrowWorld implements ConceptWorld {
    static final class SliceEnd extends RuntimeException {
        SliceEnd() { super("observation/time slice exhausted", null, false, false); }
    }
    private final ConceptWorld source;
    private final Map<BlockPos, Cell> cells = new HashMap<>();
    private final Map<BlockPos, Boolean> loaded = new HashMap<>();
    private final Map<BlockPos, JsonObject> features = new HashMap<>();
    private final Map<String, BlockPos> surfaces = new HashMap<>();
    private record Cell(boolean known, boolean passable, boolean support, boolean dry, double cost) {}
    private Set<BlockPos> removed = Set.of();
    private long deadline = Long.MAX_VALUE;
    private int units, observations;
    GrowWorld(ConceptWorld source) { this.source = source; }
    void slice(long deadlineNanos, Set<BlockPos> edits) { deadline = deadlineNanos; removed = edits; units = 0; }
    int observations() { return observations; }
    private void charge(int count) {
        if (System.nanoTime() > deadline || units + count > 5000 || observations + count > 250_000) throw new SliceEnd();
        units += count; observations += count;
    }
    private Cell cell(BlockPos p) {
        if (System.nanoTime() > deadline) throw new SliceEnd();
        return cells.computeIfAbsent(p.toImmutable(), key -> {
            charge(5); boolean known = source.known(key);
            return known ? new Cell(true, source.passable(key), source.support(key), source.dry(key), source.breakCost(key))
                : new Cell(false, false, false, false, Double.POSITIVE_INFINITY);
        });
    }
    public boolean known(BlockPos p) {
        if(System.nanoTime()>deadline) throw new SliceEnd();
        return loaded.computeIfAbsent(p.toImmutable(),key -> { charge(1); return source.known(key); });
    }
    public boolean passable(BlockPos p) { return cell(p).known() && (removed.contains(p) || cell(p).passable()); }
    public boolean support(BlockPos p) { return !removed.contains(p) && cell(p).support(); }
    public boolean dry(BlockPos p) { return cell(p).dry(); }
    public double breakCost(BlockPos p) { return removed.contains(p) ? 0 : cell(p).cost(); }
    public BlockPos surface(int x, int z) {
        String key = x + "," + z;
        if (!surfaces.containsKey(key)) { charge(1); surfaces.put(key, source.surface(x, z)); }
        return surfaces.get(key);
    }
    public JsonObject features(BlockPos p) {
        if (System.nanoTime() > deadline) throw new SliceEnd();
        return features.computeIfAbsent(p.toImmutable(), k -> { charge(96); return source.features(k).deepCopy(); });
    }
    /** Incremental fingerprint validation, including loading, hazards, supports and hardness. */
    boolean unchanged(BlockPos p) {
        Cell c = cells.get(p);
        return (!loaded.containsKey(p) || loaded.get(p)==source.known(p))
            && (c == null || c.known() == source.known(p) && (!c.known()
            || c.passable() == source.passable(p) && c.support() == source.support(p)
            && c.dry() == source.dry(p) && c.cost() == source.breakCost(p)));
    }
    boolean featuresUnchanged(BlockPos p) {
        String key=p.getX()+","+p.getZ();
        return source.known(p) && features.get(p).equals(source.features(p))
            && (!surfaces.containsKey(key) || java.util.Objects.equals(surfaces.get(key),source.surface(p.getX(),p.getZ())));
    }
    java.util.List<BlockPos> observedFeatures() { return java.util.List.copyOf(features.keySet()); }
    java.util.List<BlockPos> observedCells() {
        var all=new java.util.HashSet<>(cells.keySet()); all.addAll(loaded.keySet()); return java.util.List.copyOf(all);
    }
}
