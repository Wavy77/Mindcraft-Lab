package com.wavy.andynative.planner;

import java.util.List;
import java.util.Objects;
import net.minecraft.block.BlockState;
import net.minecraft.block.FallingBlock;
import net.minecraft.client.MinecraftClient;
import net.minecraft.item.BlockItem;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;

/**
 * Owns one sticky scaffold choice. Consumers declare properties; this service
 * alone inspects inventory and resolves those properties to a concrete item.
 */
public final class ScaffoldMaterialService {
    private static final List<String> ALLOWED_ITEMS = List.of(
        "dirt", "sand", "red_sand", "gravel", "cobblestone", "cobbled_deepslate", "netherrack", "stone",
        "granite", "diorite", "andesite", "deepslate",
        "oak_planks", "spruce_planks", "birch_planks", "jungle_planks",
        "acacia_planks", "dark_oak_planks", "mangrove_planks", "cherry_planks",
        "pale_oak_planks", "crimson_planks", "warped_planks", "bamboo_planks"
    );

    private final ScaffoldPolicy.Selection selection = new ScaffoldPolicy.Selection();
    private ScaffoldRequirement requirement = ScaffoldRequirement.ROUTE_DEFAULT;
    private String scope = "route_default";

    public synchronized void activate(String nextScope, ScaffoldRequirement nextRequirement) {
        String normalizedScope = nextScope == null || nextScope.isBlank() ? "route_default" : nextScope;
        ScaffoldRequirement normalizedRequirement = Objects.requireNonNullElse(
            nextRequirement,
            ScaffoldRequirement.ROUTE_DEFAULT
        );
        if (!scope.equals(normalizedScope) || !requirement.equals(normalizedRequirement)) {
            scope = normalizedScope;
            requirement = normalizedRequirement;
            selection.reset();
        }
    }

    public synchronized void resetToRouteDefault() {
        activate("route_default", ScaffoldRequirement.ROUTE_DEFAULT);
    }

    /** Choose before A* starts; A* receives this fixed material profile. */
    public synchronized ScaffoldPolicy.Material selectForRoute(MinecraftClient client) {
        // A falling choice remains legal for routes whose individual placement
        // edges are supported. MinecraftTerrain rejects unsupported edges with
        // this fixed profile instead of changing materials during expansion.
        return selection.select(materials(client, false), requirement, true, false);
    }

    /** Reuses the route choice unless it is exhausted or physically invalid. */
    public synchronized ScaffoldPolicy.Material selectForPlacement(
        MinecraftClient client,
        boolean supportedBelow,
        boolean nearHeat
    ) {
        return selectForPlacement(client, supportedBelow, nearHeat, false);
    }

    synchronized ScaffoldPolicy.Material selectForPlacement(MinecraftClient client, boolean supportedBelow,
        boolean nearHeat, boolean diffuserRoute) {
        return selection.select(materials(client, diffuserRoute), requirement, supportedBelow, nearHeat);
    }

    public synchronized void placed() {
        selection.placed();
    }

    public synchronized String item() {
        return selection.item();
    }

    public synchronized int remaining() {
        return selection.remaining();
    }

    public synchronized String scope() {
        return scope;
    }

    public synchronized ScaffoldRequirement requirement() {
        return requirement;
    }

    private static List<ScaffoldPolicy.Material> materials(MinecraftClient client, boolean diffuserRoute) {
        java.util.Map<String, ScaffoldPolicy.Material> result = new java.util.TreeMap<>();
        java.util.Map<String, Integer> counts = new java.util.TreeMap<>();
        for (int slot = 0; slot < 36; slot++) {
            ItemStack stack = client.player.getInventory().getStack(slot);
            if (stack.isEmpty() || !(stack.getItem() instanceof BlockItem blockItem)) continue;
            String id = Registries.ITEM.getId(stack.getItem()).getPath();
            if (diffuserRoute ? !BlockSupportChecks.isDiffuserScaffold(client, stack) : !ALLOWED_ITEMS.contains(id)) continue;
            counts.merge(id, stack.getCount(), Integer::sum);
            BlockState state = blockItem.getBlock().getDefaultState();
            boolean gravity = state.getBlock() instanceof FallingBlock;
            boolean flammable = state.isBurnable();
            boolean planks = id.endsWith("_planks");
            result.put(id, new ScaffoldPolicy.Material(
                id,
                counts.get(id),
                gravity,
                flammable,
                planks ? 0.8 : 0.2
            ));
        }
        return result.values().stream().map(material -> new ScaffoldPolicy.Material(
            material.item(), counts.getOrDefault(material.item(), 0), material.falling(),
            material.flammable(), material.replacement()
        )).toList();
    }
}
