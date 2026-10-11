#!/usr/bin/env python3
"""Generate a texture-derived, geometry-preserving vision resource pack."""

from __future__ import annotations

import argparse
import hashlib
import html
import io
import json
import math
import shutil
import tempfile
import zipfile
from collections import Counter
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw


PACK_FOLDER = "nd-vision-1.21.11"
PACK_ID = f"file/{PACK_FOLDER}"
GENERATOR_VERSION = 2
WATER = (22, 137, 212)
LAVA = (255, 90, 0)
INVISIBLE_BLOCKS = {
    "air",
    "cave_air",
    "void_air",
    "barrier",
    "light",
    "structure_void",
    "moving_piston",
}


def parse_args() -> argparse.Namespace:
    home = Path.home()
    default_jar = home / "Library/Application Support/minecraft/versions/1.21.11/1.21.11.jar"
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser()
    parser.add_argument("--client-jar", type=Path, default=default_jar)
    parser.add_argument("--output", type=Path, default=root / "generated" / PACK_FOLDER)
    parser.add_argument("--site", type=Path, default=root / "site")
    parser.add_argument("--install", type=Path, help="Andy BODY resourcepacks directory")
    return parser.parse_args()


def dump_json(value: Any) -> str:
    return json.dumps(value, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def write_text(path: Path, value: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(value, encoding="utf-8")


def normalize_resource(value: str, kind: str) -> tuple[str, str]:
    namespace, separator, path = value.partition(":")
    if not separator:
        namespace, path = "minecraft", namespace
    prefix = f"{kind}/"
    if path.startswith(prefix):
        path = path[len(prefix):]
    return namespace, path


def asset_name(namespace: str, kind: str, path: str, suffix: str) -> str:
    return f"assets/{namespace}/{kind}/{path}{suffix}"


def model_references(node: Any) -> list[str]:
    found: list[str] = []
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "model" and isinstance(value, str):
                found.append(value)
            else:
                found.extend(model_references(value))
    elif isinstance(node, list):
        for value in node:
            found.extend(model_references(value))
    return found


def replace_model_references(node: Any, replacements: dict[str, str]) -> Any:
    if isinstance(node, dict):
        return {
            key: replacements[value] if key == "model" and isinstance(value, str) else replace_model_references(value, replacements)
            for key, value in node.items()
        }
    if isinstance(node, list):
        return [replace_model_references(value, replacements) for value in node]
    return node


class VanillaAssets:
    def __init__(self, jar: Path):
        self.archive = zipfile.ZipFile(jar)
        self.names = set(self.archive.namelist())
        self.models: dict[str, dict[str, Any] | None] = {}
        self.texture_stats: dict[str, tuple[tuple[int, int, int], bool, Image.Image | None]] = {}

    def read_json(self, name: str) -> dict[str, Any]:
        return json.loads(self.archive.read(name))

    def model(self, resource: str) -> dict[str, Any] | None:
        namespace, path = normalize_resource(resource, "block")
        key = f"{namespace}:block/{path}"
        if key not in self.models:
            name = asset_name(namespace, "models/block", path, ".json")
            self.models[key] = self.read_json(name) if name in self.names else None
        return self.models[key]

    def model_chain(self, resource: str) -> list[tuple[str, dict[str, Any]]]:
        chain: list[tuple[str, dict[str, Any]]] = []
        seen: set[str] = set()
        current = resource
        while current and current not in seen:
            seen.add(current)
            model = self.model(current)
            if model is None:
                break
            chain.append((current, model))
            parent = model.get("parent")
            current = parent if isinstance(parent, str) else ""
        chain.reverse()
        return chain

    def resolved_textures(self, resource: str) -> dict[str, str]:
        definitions: dict[str, str] = {}
        for _, model in self.model_chain(resource):
            for key, value in model.get("textures", {}).items():
                if isinstance(value, str):
                    definitions[key] = value

        def resolve(value: str, stack: set[str]) -> str | None:
            if not value.startswith("#"):
                return value
            key = value[1:]
            if key in stack or key not in definitions:
                return None
            return resolve(definitions[key], stack | {key})

        return {
            key: resolved
            for key, value in definitions.items()
            if (resolved := resolve(value, {key})) is not None
        }

    def has_geometry(self, resource: str) -> bool:
        return any(isinstance(model.get("elements"), list) and model["elements"] for _, model in self.model_chain(resource))

    def texture(self, resource: str) -> tuple[tuple[int, int, int], bool, Image.Image | None]:
        namespace, path = normalize_resource(resource, "block")
        key = f"{namespace}:block/{path}"
        if key in self.texture_stats:
            return self.texture_stats[key]
        name = asset_name(namespace, "textures/block", path, ".png")
        if name not in self.names:
            result = ((127, 127, 127), False, None)
            self.texture_stats[key] = result
            return result

        image = Image.open(io.BytesIO(self.archive.read(name))).convert("RGBA")
        meta_name = name + ".mcmeta"
        if meta_name in self.names and image.height >= image.width:
            image = image.crop((0, 0, image.width, image.width))
        pixels = [pixel for pixel in image.getdata() if pixel[3] >= 32]
        if not pixels:
            result = ((127, 127, 127), True, image)
        else:
            # Trim extreme dark and bright details, then use channel medians.
            # This keeps furnace openings and ore glints from taking over a face.
            ordered = sorted(pixels, key=lambda p: (p[0] * 3 + p[1] * 6 + p[2]) / 10)
            selected = ordered[len(ordered) // 10:max(len(ordered) // 10 + 1, len(ordered) * 9 // 10)]
            rgb = tuple(sorted(pixel[i] for pixel in selected)[len(selected) // 2] for i in range(3))
            translucent = any(alpha < 250 for _, _, _, alpha in pixels) or len(pixels) < image.width * image.height
            result = (rgb, translucent, image)
        self.texture_stats[key] = result
        return result


def reference_for_block(assets: VanillaAssets, models: list[str]) -> tuple[tuple[int, int, int], str, str]:
    textures: list[tuple[str, str]] = []
    has_geometry = False
    for model in models:
        has_geometry = has_geometry or assets.has_geometry(model)
        textures.extend(assets.resolved_textures(model).items())
    usable = [(key, texture, assets.texture(texture)) for key, texture in set(textures)]
    usable = [(key, texture, stat) for key, texture, stat in usable if stat[2] is not None]
    if not usable:
        return (127, 127, 127), "", "model" if has_geometry else "special_renderer"
    priority = {"side": 0, "all": 1, "top": 2, "particle": 3}
    if any("grass_block_top" in texture for _, texture, _ in usable):
        usable = sorted(usable, key=lambda item: (0 if "grass_block_top" in item[1] else 1, item[1], item[0]))
    else:
        usable = sorted(usable, key=lambda item: (priority.get(item[0], 4), item[1], item[0]))
    _, source_texture, chosen = usable[0]
    rgb = chosen[0]
    if not has_geometry:
        return rgb, source_texture, "special_renderer"
    translucent = any(stat[1] for _, _, stat in usable)
    return rgb, source_texture, "cutout_or_translucent" if translucent else "opaque_model"


def flat_texture(source: Image.Image | None, color: tuple[int, int, int]) -> Image.Image:
    if source is None:
        source = Image.new("RGBA", (16, 16), (255, 255, 255, 255))
    visible_alpha = sorted(pixel[3] for pixel in source.getdata() if pixel[3] >= 32)
    alpha = visible_alpha[len(visible_alpha) // 2] if visible_alpha else 255
    return Image.new("RGBA", source.size).copy() if not visible_alpha else Image.merge(
        "RGBA",
        (*[Image.new("L", source.size, channel) for channel in color],
         source.getchannel("A").point(lambda value: alpha if value >= 32 else 0)),
    )


def fluid_texture(size: int, color: tuple[int, int, int], alpha: int, flowing: bool) -> Image.Image:
    return Image.new("RGBA", (size, size), (*color, alpha))


def write_block_entity_textures(assets: VanillaAssets, pack: Path) -> int:
    roots = ("chest/", "bed/", "signs/", "shulker/", "banner/")
    prefix = "assets/minecraft/textures/entity/"
    names = sorted(name for name in assets.names if name.startswith(prefix)
                   and name.endswith(".png") and name[len(prefix):].startswith(roots))
    for name in names:
        source = Image.open(io.BytesIO(assets.archive.read(name))).convert("RGBA")
        relative = name[len(prefix):]
        if relative.startswith("banner/") and relative != "banner/base.png":
            result = Image.new("RGBA", source.size, (0, 0, 0, 0))
        else:
            visible = sorted((pixel for pixel in source.getdata() if pixel[3] >= 32),
                             key=lambda pixel: (pixel[0] * 3 + pixel[1] * 6 + pixel[2]) / 10)
            trimmed = visible[len(visible) // 10:max(len(visible) // 10 + 1, len(visible) * 9 // 10)]
            color = tuple(sorted(pixel[channel] for pixel in trimmed)[len(trimmed) // 2]
                          for channel in range(3)) if trimmed else (127, 127, 127)
            result = flat_texture(source, color)
        destination = pack / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        result.save(destination)
    return len(names)


def safe_component(value: str) -> str:
    return "".join(character if character.isalnum() or character in "_-" else "_" for character in value)


def build_pack(assets: VanillaAssets, pack: Path) -> list[dict[str, Any]]:
    state_prefix = "assets/minecraft/blockstates/"
    state_names = sorted(name for name in assets.names if name.startswith(state_prefix) and name.endswith(".json"))
    blocks: list[dict[str, Any]] = []
    states: dict[str, dict[str, Any]] = {}
    references: dict[str, list[str]] = {}
    for name in state_names:
        block_id = name[len(state_prefix):-5]
        state = assets.read_json(name)
        models = sorted(set(model_references(state)))
        reference_rgb, source_texture, render_class = reference_for_block(assets, models)
        if block_id in INVISIBLE_BLOCKS:
            render_class = "non_visible"
        elif block_id in {"water", "lava"}:
            render_class = "fluid"
        blocks.append({
            "id": block_id,
            "vanilla_rgb": list(reference_rgb),
            "source_texture": source_texture,
            "render_class": render_class,
        })
        states[block_id] = state
        references[block_id] = models

    for block in blocks:
        block["rgb"] = list(WATER if block["id"] == "water" else LAVA if block["id"] == "lava" else block["vanilla_rgb"])
        block["hex"] = "#" + "".join(f"{channel:02X}" for channel in block["rgb"])
        block["method_used_to_compute_color"] = (
            "fixed_fluid_material_color" if block["id"] in {"water", "lava"}
            else "trimmed_luminance_channel_median"
        )
    block_by_id = {block["id"]: block for block in blocks}

    write_text(pack / ".nd-vision-generated", f"generator_version={GENERATOR_VERSION}\n")
    write_text(pack / "pack.mcmeta", dump_json({
        "pack": {
            "description": "Andy simplified texture-derived Minecraft surfaces",
            "min_format": 75,
            "max_format": 75,
        }
    }))
    icon = Image.new("RGB", (128, 128), WATER)
    icon_draw = ImageDraw.Draw(icon)
    icon_draw.rectangle((31, 31, 96, 96), fill=LAVA)
    icon.save(pack / "pack.png")

    for block_id in sorted(states):
        block = block_by_id[block_id]
        if block["render_class"] == "non_visible":
            continue
        replacements: dict[str, str] = {}
        for model_ref in references[block_id]:
            namespace, model_path = normalize_resource(model_ref, "block")
            original = assets.model(model_ref)
            if original is None:
                continue
            model_copy = json.loads(json.dumps(original))
            resolved = assets.resolved_textures(model_ref)
            generated_textures: dict[str, str] = {}
            for key, source_ref in sorted(resolved.items()):
                digest = hashlib.sha1(source_ref.encode("utf-8")).hexdigest()[:8]
                texture_name = f"{safe_component(key)}_{digest}"
                resource = f"andy_vision:block/{block_id}/{texture_name}"
                generated_textures[key] = resource
                _, _, source_image = assets.texture(source_ref)
                output_texture = pack / f"assets/andy_vision/textures/block/{block_id}/{texture_name}.png"
                output_texture.parent.mkdir(parents=True, exist_ok=True)
                face_rgb = assets.texture(source_ref)[0]
                flat_texture(source_image, face_rgb).save(output_texture)
            if not generated_textures:
                generated_textures["all"] = f"andy_vision:block/{block_id}/solid"
                output_texture = pack / f"assets/andy_vision/textures/block/{block_id}/solid.png"
                output_texture.parent.mkdir(parents=True, exist_ok=True)
                flat_texture(None, tuple(block["rgb"])).save(output_texture)

            model_copy.setdefault("textures", {}).update(generated_textures)

            unique_path = f"{block_id}/{model_path}"
            replacements[model_ref] = f"andy_vision:block/{unique_path}"
            replacements[f"{namespace}:block/{model_path}"] = f"andy_vision:block/{unique_path}"
            write_text(pack / f"assets/andy_vision/models/block/{unique_path}.json", dump_json(model_copy))

        overridden = replace_model_references(states[block_id], replacements)
        write_text(pack / f"assets/minecraft/blockstates/{block_id}.json", dump_json(overridden))

    fluid_dir = pack / "assets/minecraft/textures/block"
    fluid_dir.mkdir(parents=True, exist_ok=True)
    fluid_texture(16, WATER, 173, False).save(fluid_dir / "water_still.png")
    fluid_texture(32, WATER, 173, True).save(fluid_dir / "water_flow.png")
    fluid_texture(16, LAVA, 255, False).save(fluid_dir / "lava_still.png")
    fluid_texture(32, LAVA, 255, True).save(fluid_dir / "lava_flow.png")
    write_block_entity_textures(assets, pack)
    return blocks


def write_manifest(pack: Path, blocks: list[dict[str, Any]]) -> None:
    manifest = {
        "schema_version": 2,
        "generator_version": GENERATOR_VERSION,
        "minecraft_version": "1.21.11",
        "resource_pack_format": 75,
        "pack_id": PACK_ID,
        "fluid_base_colors": {"water": "#1689D4", "lava": "#FF5A00"},
        "water_alpha": 0.68,
        "color_role": "texture-derived material cue, not a unique block identifier",
        "notes": "RGB values are base texture colors. Vanilla face shading and biome tint can alter screenshot pixels.",
        "blocks": blocks,
    }
    write_text(pack / "palette.json", dump_json(manifest))
    rows = ["block_id,hex,r,g,b,render_class,source_texture"]
    for block in blocks:
        rows.append(",".join([
            block["id"], block["hex"], *(str(value) for value in block["rgb"]),
            block["render_class"], block["source_texture"],
        ]))
    write_text(pack / "palette.csv", "\n".join(rows) + "\n")


COMMON_BLOCKS = """oak_log spruce_log birch_log jungle_log acacia_log dark_oak_log mangrove_log cherry_log
oak_wood spruce_wood birch_wood oak_leaves spruce_leaves birch_leaves jungle_leaves acacia_leaves
dark_oak_leaves mangrove_leaves cherry_leaves grass_block dirt coarse_dirt podzol stone cobblestone
deepslate cobbled_deepslate granite diorite andesite sand red_sand gravel clay mud water lava obsidian
crafting_table furnace blast_furnace smoker coal_ore iron_ore copper_ore gold_ore redstone_ore
lapis_ore diamond_ore emerald_ore deepslate_coal_ore deepslate_iron_ore deepslate_copper_ore
deepslate_gold_ore deepslate_redstone_ore deepslate_lapis_ore deepslate_diamond_ore
oak_planks spruce_planks birch_planks jungle_planks acacia_planks dark_oak_planks mangrove_planks
cherry_planks bedrock netherrack nether_bricks basalt blackstone glowstone torch glass snow ice
short_grass tall_grass fern moss_block oak_sapling wheat cactus sugar_cane""".split()


def write_common_reference(site: Path, manifest: dict[str, Any]) -> int:
    by_id = {block["id"]: block for block in manifest["blocks"]}
    entries = []
    for block_id in COMMON_BLOCKS:
        if block_id not in by_id:
            continue
        block = by_id[block_id]
        entries.append({
            "block_id": f"minecraft:{block_id}",
            "representative_rgb": block["hex"],
            "source_texture": block["source_texture"],
            "method_used_to_compute_color": block["method_used_to_compute_color"],
            "render_class": block["render_class"],
        })
    write_text(site / "common-blocks.json", dump_json({
        "minecraft_version": "1.21.11",
        "description": "Base texture colors for inspection only; biome tint and lighting can alter screenshot pixels.",
        "blocks": entries,
    }))
    return len(entries)


def write_texture_comparison(assets: VanillaAssets, pack: Path, site: Path) -> None:
    samples = {
        "stone": "minecraft:block/stone",
        "dirt": "minecraft:block/dirt",
        "oak_log": "minecraft:block/oak_log",
        "oak_leaves": "minecraft:block/oak_leaves",
        "grass_block_top": "minecraft:block/grass_block_top",
        "sand": "minecraft:block/sand",
        "gravel": "minecraft:block/gravel",
        "cobblestone": "minecraft:block/cobblestone",
    }
    scale, row_height = 5, 116
    sheet = Image.new("RGB", (420, row_height * len(samples) + 28), (245, 246, 242))
    draw = ImageDraw.Draw(sheet)
    draw.text((164, 7), "VANILLA", fill=(20, 20, 20))
    draw.text((290, 7), "SIMPLIFIED", fill=(20, 20, 20))
    for row, (label, resource) in enumerate(samples.items()):
        source = assets.texture(resource)[2]
        if source is None:
            continue
        block_id = "grass_block" if label == "grass_block_top" else label
        digest = hashlib.sha1(resource.encode("utf-8")).hexdigest()[:8]
        folder = pack / f"assets/andy_vision/textures/block/{block_id}"
        matches = sorted(folder.glob(f"*_{digest}.png"))
        if not matches:
            continue
        simplified = Image.open(matches[0]).convert("RGBA")
        y = 32 + row * row_height
        draw.text((8, y + 38), label, fill=(20, 20, 20))
        for x, image in ((155, source), (285, simplified)):
            resized = image.resize((80, 80), Image.Resampling.NEAREST)
            sheet.paste(resized, (x, y), resized)
    draw.text((8, row_height * len(samples) + 7), "Base textures; grass and leaves receive biome tint in game.", fill=(45, 45, 45))
    sheet.save(site / "common-textures-before-after.png")


def write_site(site: Path, manifest: dict[str, Any]) -> None:
    write_text(site / ".nd-vision-generated", f"generator_version={GENERATOR_VERSION}\n")
    write_text(site / "palette.json", dump_json(manifest))
    write_text(site / "palette.js", "window.ND_VISION_PALETTE = " + json.dumps(manifest, separators=(",", ":")) + ";\n")
    write_text(site / "index.html", """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>ND Vision Palette</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <main>
    <header>
      <p class="eyebrow">MINECRAFT 1.21.11 · ANDY BODY</p>
      <h1>ND Vision Palette</h1>
      <p class="lede">Representative material colors from vanilla textures. Similar blocks may share colors; lighting and biome tint affect the scene.</p>
    </header>
    <section class="controls" aria-label="Palette controls">
      <label><span>Find a block</span><input id="search" type="search" placeholder="oak, ore, #AABBCC…" autofocus></label>
      <label><span>Render class</span><select id="render-class"><option value="">All classes</option></select></label>
      <output id="count"></output>
    </section>
    <aside class="legend">
      <span><i style="--color:#1689D4"></i>Water · alpha 0.68</span>
      <span><i style="--color:#FF5A00"></i>Lava</span>
    </aside>
    <section id="grid" class="grid" aria-live="polite"></section>
  </main>
  <template id="card-template">
    <article class="card"><button class="swatch" title="Copy hex"></button><div><h2></h2><code></code><p></p></div></article>
  </template>
  <script src="palette.js"></script>
  <script src="app.js"></script>
</body>
</html>
""")
    write_text(site / "styles.css", """:root{color-scheme:dark;--ink:#ecf4f8;--muted:#91a4ae;--panel:#111a20;--line:#293941;--accent:#5eead4}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 18% 0,#17333a 0,#091014 34rem);color:var(--ink);font:15px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace}main{width:min(1440px,calc(100% - 40px));margin:auto;padding:54px 0 80px}.eyebrow{color:var(--accent);letter-spacing:.16em;font-weight:700}h1{font:700 clamp(42px,8vw,92px)/.95 system-ui;margin:.15em 0}.lede{max-width:690px;color:var(--muted);font-size:17px}.controls{position:sticky;top:0;z-index:2;display:grid;grid-template-columns:minmax(260px,1fr) 220px auto;gap:14px;align-items:end;margin:36px 0 16px;padding:14px;background:#091014e8;border:1px solid var(--line);backdrop-filter:blur(16px)}label span{display:block;color:var(--muted);font-size:12px;margin-bottom:6px}input,select{width:100%;border:1px solid var(--line);background:#101a20;color:var(--ink);padding:11px 12px;font:inherit}output{padding:11px;color:var(--accent);text-align:right}.legend{display:flex;gap:22px;flex-wrap:wrap;margin:18px 0 28px;color:var(--muted)}.legend span{display:flex;align-items:center;gap:8px}.legend i{width:18px;height:18px;background:var(--color);border:1px solid #60717a}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}.card{min-width:0;display:grid;grid-template-columns:72px 1fr;gap:13px;padding:10px;background:var(--panel);border:1px solid var(--line)}.swatch{width:72px;height:72px;border:5px solid #000;background:var(--swatch);cursor:pointer}.card h2{overflow-wrap:anywhere;margin:3px 0 8px;font:650 15px/1.15 system-ui}.card code{color:var(--accent)}.card p{color:var(--muted);font-size:11px;margin:7px 0 0}.empty{grid-column:1/-1;padding:80px;text-align:center;color:var(--muted)}@media(max-width:720px){main{width:min(100% - 22px,1440px);padding-top:28px}.controls{grid-template-columns:1fr;position:static}output{text-align:left}.grid{grid-template-columns:1fr}}
""")
    write_text(site / "app.js", """const manifest=window.ND_VISION_PALETTE;const blocks=manifest.blocks;const search=document.querySelector('#search');const filter=document.querySelector('#render-class');const grid=document.querySelector('#grid');const count=document.querySelector('#count');const template=document.querySelector('#card-template');[...new Set(blocks.map(b=>b.render_class))].sort().forEach(value=>{const option=document.createElement('option');option.value=value;option.textContent=value.replaceAll('_',' ');filter.append(option)});function render(){const query=search.value.trim().toLowerCase();const renderClass=filter.value;const shown=blocks.filter(block=>(!renderClass||block.render_class===renderClass)&&(!query||`${block.id} ${block.hex} ${block.render_class}`.toLowerCase().includes(query)));grid.replaceChildren();count.value=`${shown.length} / ${blocks.length} blocks`;for(const block of shown){const card=template.content.firstElementChild.cloneNode(true);const swatch=card.querySelector('.swatch');swatch.style.setProperty('--swatch',block.hex);swatch.ariaLabel=`Copy ${block.hex} for ${block.id}`;swatch.addEventListener('click',async()=>{await navigator.clipboard?.writeText(block.hex);swatch.title=`Copied ${block.hex}`});card.querySelector('h2').textContent=block.id;card.querySelector('code').textContent=block.hex;card.querySelector('p').textContent=block.render_class.replaceAll('_',' ');grid.append(card)}if(!shown.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='No blocks match this filter.';grid.append(empty)}}search.addEventListener('input',render);filter.addEventListener('change',render);render();
""")

    swatch = 42
    columns = 16
    rows = math.ceil(len(manifest["blocks"]) / columns)
    sheet = Image.new("RGB", (columns * swatch, rows * swatch), (9, 16, 20))
    draw = ImageDraw.Draw(sheet)
    for index, block in enumerate(manifest["blocks"]):
        x = (index % columns) * swatch
        y = (index // columns) * swatch
        draw.rectangle((x + 3, y + 3, x + swatch - 4, y + swatch - 4), fill=tuple(block["rgb"]))
    sheet.save(site / "palette-contact-sheet.png")


def replace_generated(target: Path, builder) -> None:
    target = target.resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=target.name + ".tmp-", dir=target.parent))
    try:
        builder(staging)
        if target.exists():
            marker = target / ".nd-vision-generated"
            if not marker.is_file():
                raise RuntimeError(f"Refusing to replace unrecognized directory: {target}")
            shutil.rmtree(target)
        staging.replace(target)
    except Exception:
        shutil.rmtree(staging, ignore_errors=True)
        raise


def tree_checksum(root: Path) -> str:
    digest = hashlib.sha256()
    for path in sorted(item for item in root.rglob("*") if item.is_file() and item.name != "pack.sha256"):
        digest.update(path.relative_to(root).as_posix().encode("utf-8") + b"\0")
        digest.update(path.read_bytes())
    return digest.hexdigest()


def main() -> None:
    args = parse_args()
    if not args.client_jar.is_file():
        raise SystemExit(f"Minecraft client JAR not found: {args.client_jar}")
    assets = VanillaAssets(args.client_jar)
    generated_blocks: list[dict[str, Any]] = []

    def build(staging: Path) -> None:
        generated_blocks.extend(build_pack(assets, staging))
        write_manifest(staging, generated_blocks)
        write_text(staging / "pack.sha256", tree_checksum(staging) + "\n")

    replace_generated(args.output, build)
    manifest = json.loads((args.output / "palette.json").read_text(encoding="utf-8"))
    replace_generated(args.site, lambda staging: write_site(staging, manifest))
    common_count = write_common_reference(args.site, manifest)
    write_texture_comparison(assets, args.output, args.site)
    if args.install:
        install_target = args.install.resolve() / PACK_FOLDER
        replace_generated(install_target, lambda staging: shutil.copytree(args.output, staging, dirs_exist_ok=True))
    counts = Counter(block["render_class"] for block in generated_blocks)
    print(f"Generated {len(generated_blocks)} block IDs at {args.output}")
    print("Render classes: " + ", ".join(f"{key}={counts[key]}" for key in sorted(counts)))
    print(f"Palette site: {args.site / 'index.html'}")
    print(f"Common-block reference: {common_count} entries at {args.site / 'common-blocks.json'}")
    if args.install:
        print(f"Installed BODY-only pack: {args.install.resolve() / PACK_FOLDER}")


if __name__ == "__main__":
    main()
