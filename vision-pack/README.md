# Andy simplified vision pack

The generator reads the Minecraft 1.21.11 client JAR and replaces block-model textures with flat material colors. It retains blockstates, model elements, face assignments, and the original transparency silhouette. F8 toggles the resource pack in Andy's BODY client only.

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

The generator takes each source texture's visible pixels, removes the darkest and brightest 10% by luminance, and uses the median of each RGB channel. Every visible pixel in the generated texture gets that one color. Alpha becomes the original shape mask with a uniform visible alpha, so leaves and other cutouts retain their silhouette without internal texture or added outlines. Water and lava use solid blue and orange textures with no motifs; water remains translucent. Similar textures can produce identical colors.

Vanilla lighting, face shading, and biome tint remain active. Ambient occlusion and biome blend are disabled by the existing F8 control while the pack is active; prior settings are restored when it turns off. The lookup records base texture colors; screen pixels can vary with lighting, tint, and water compositing. Chest, bed, sign, shulker-box, and banner artwork is flattened; banner pattern layers become transparent. Their rendered geometry remains intact. Other special block-entity renderers may retain vanilla artwork.

`vision-pack/site/common-blocks.json` is the machine-readable reference for common blocks. `vision-pack/site/index.html` browses the full manifest. Neither is read by Andy's concepts or behavior. `vision-pack/site/common-textures-before-after.png` compares representative source textures and generated flat textures side by side. The validator checks blockstate structure. For an in-world comparison, face the same terrain in Andy's BODY window and press F8 twice, capturing one frame in each mode. The operator client is unaffected.

Generated files are installed only under `fabric/andy-native-body/run/andy/resourcepacks`. A running BODY client may need F8 off and on again to reload a newly generated pack.
