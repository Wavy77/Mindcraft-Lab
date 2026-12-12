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
    record ViewKey(com.wavy.andynative.perception.ViewPose pose,Set<BlockPos> removed,Set<BlockPos> placed) {}
    private final Map<ViewKey,JsonObject> views=new java.util.LinkedHashMap<>();
    private long viewSequence;
    private record Cell(boolean known, boolean passable, boolean support, boolean dry, double cost, boolean placeable) {}
    private Set<BlockPos> removed = Set.of();
    private Set<BlockPos> placed = Set.of();
    private long deadline = Long.MAX_VALUE;
    private int units, observations;
    GrowWorld(ConceptWorld source) { this.source = source; }
    public com.wavy.andynative.perception.ViewSensor vision() { return source.vision(); }
    DiffuserPerception.State initialPerception(BlockPos start) {
        if(vision()==null) return null;
        var pose=vision().initialPose(start);
        return DiffuserPerception.observe(null,pose,observe(pose,Set.of(),Set.of()),0);
    }
    JsonObject observe(com.wavy.andynative.perception.ViewPose pose,Set<BlockPos> edits,Set<BlockPos> additions) {
        if(System.nanoTime()>deadline) throw new SliceEnd();
        var key=new ViewKey(pose,Set.copyOf(edits),Set.copyOf(additions));
        var value=views.get(key);
        if(value==null) {
            charge(1024);value=vision().observe(pose,key.removed(),key.placed()).deepCopy();
            value.addProperty("sample_id",++viewSequence);views.put(key,value);
        }
        return value;
    }
    int viewCount() { return views.size(); }
    java.util.List<ViewKey> observedViews() { return java.util.List.copyOf(views.keySet()); }
    boolean viewUnchanged(ViewKey key) {
        return com.wavy.andynative.perception.EyeRayPerception.fingerprint(views.get(key)).equals(
            com.wavy.andynative.perception.EyeRayPerception.fingerprint(vision().observe(key.pose(),key.removed(),key.placed())));
    }
    void slice(long deadlineNanos, Set<BlockPos> edits) { deadline = deadlineNanos; removed = edits; units = 0; }
    void slice(long deadlineNanos, Set<BlockPos> edits, Set<BlockPos> additions) {
        slice(deadlineNanos, edits); placed=additions;
    }
    int observations() { return observations; }
    void checkpoint() { if(System.nanoTime()>deadline)throw new SliceEnd(); }
    private void charge(int count) {
        if (System.nanoTime() > deadline || units + count > 5000 || observations + count > 250_000) throw new SliceEnd();
        units += count; observations += count;
    }
    private Cell cell(BlockPos p) {
        if (System.nanoTime() > deadline) throw new SliceEnd();
        return cells.computeIfAbsent(p.toImmutable(), key -> {
            charge(6); boolean known = source.known(key);
            return known ? new Cell(true, source.passable(key), source.support(key), source.dry(key), source.breakCost(key),source.placeable(key))
                : new Cell(false, false, false, false, Double.POSITIVE_INFINITY,false);
        });
    }
    public boolean known(BlockPos p) {
        if(System.nanoTime()>deadline) throw new SliceEnd();
        return loaded.computeIfAbsent(p.toImmutable(),key -> { charge(1); return source.known(key); });
    }
    public boolean passable(BlockPos p) { return !placed.contains(p) && cell(p).known() && (removed.contains(p) || cell(p).passable()); }
    public boolean support(BlockPos p) { return placed.contains(p) || !removed.contains(p) && cell(p).support(); }
    public boolean dry(BlockPos p) { return placed.contains(p) || cell(p).dry(); }
    public boolean placeable(BlockPos p) { return !placed.contains(p) && (removed.contains(p) ? cell(p).known() && cell(p).dry() : cell(p).placeable()); }
    public double breakCost(BlockPos p) { return placed.contains(p) ? 1 : removed.contains(p) ? 0 : cell(p).cost(); }
    public double restorationCost(BlockPos p) { return source.restorationCost(p); }
    public com.google.gson.JsonArray predictedRepairs(Set<BlockPos> removed) { return source.predictedRepairs(removed); }
    public BlockPos surface(int x, int z) {
        String key = x + "," + z;
        if (!surfaces.containsKey(key)) { charge(1); surfaces.put(key, source.surface(x, z)); }
        return surfaces.get(key);
    }
    public JsonObject features(BlockPos p) {
        if (System.nanoTime() > deadline) throw new SliceEnd();
        return features.computeIfAbsent(p.toImmutable(), k -> { charge(source.featureObservationCost()); return source.features(k).deepCopy(); });
    }
    /** Incremental fingerprint validation, including loading, hazards, supports and hardness. */
    boolean unchanged(BlockPos p) {
        Cell c = cells.get(p);
        return (!loaded.containsKey(p) || loaded.get(p)==source.known(p))
            && (c == null || c.known() == source.known(p) && (!c.known()
            || c.passable() == source.passable(p) && c.support() == source.support(p)
            && c.dry() == source.dry(p) && c.cost() == source.breakCost(p) && c.placeable()==source.placeable(p)));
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
