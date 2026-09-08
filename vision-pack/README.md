# ND Vision Pack

This directory contains the reproducible generator, decoder manifest, and human palette browser for Andy's Minecraft 1.21.11 BODY client.

Generate and install into the isolated BODY run directory:

```sh
python3 vision-pack/generate_vision_pack.py \
  --install fabric/andy-native-body/run/andy/resourcepacks
```

Validate the canonical and installed copies:

```sh
python3 vision-pack/validate_vision_pack.py \
  --installed fabric/andy-native-body/run/andy/resourcepacks/nd-vision-1.21.11
```

Open `vision-pack/site/index.html` to browse or search the complete block-to-color association. The page is self-contained and works from a local `file://` URL.

The generated pack is pinned to Minecraft 1.21.11/resource format 75. `#000000` is reserved for boundaries and fluid motifs. Water uses `#1689D4` at alpha 0.68, while lava uses opaque `#FF5A00`. Transparent water is decoded by its base color plus motif rather than by treating a composited screenshot pixel as an exact RGB identity.

Press **F8** in Andy's BODY window to toggle the pack for the current session. The binding is not registered in the OPERATOR client. Vision mode temporarily selects nearest filtering, zero mipmaps, zero biome blending, and disabled ambient occlusion, then restores Andy's prior settings when switched off. Special block-entity renderers are suppressed only while BODY vision mode is active; their generated block models provide deterministic colored markers.
