#!/usr/bin/env python3
"""Generate ND's deterministic Minecraft 1.21.11 vision resource pack.

The vanilla client JAR is the source of truth for blockstates, models, and
texture colors.  Each block registry id receives one stable code color.  Model
geometry and state dispatch are retained, while texture alpha silhouettes are
recolored and outlined for machine-visible boundaries.
"""

from __future__ import annotations

import argparse
import colorsys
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

from PIL import Image, ImageDraw, ImageFilter
from scipy.optimize import linear_sum_assignment


PACK_FOLDER = "nd-vision-1.21.11"
PACK_ID = f"file/{PACK_FOLDER}"
GENERATOR_VERSION = 1
BLACK = (0, 0, 0)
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


def srgb_to_lab(rgb: tuple[int, int, int]) -> tuple[float, float, float]:
    linear = []
    for channel in rgb:
        value = channel / 255.0
        linear.append(value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4)
    r, g, b = linear
    x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047
    y = (r * 0.2126729 + g * 0.7151522 + b * 0.0721750)
    z = (r * 0.0193339 + g * 0.1191920 + b * 0.9503041) / 1.08883

    def f(value: float) -> float:
        delta = 6 / 29
        return value ** (1 / 3) if value > delta ** 3 else value / (3 * delta ** 2) + 4 / 29

    fx, fy, fz = f(x), f(y), f(z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def rgb_distance(left: tuple[int, int, int], right: tuple[int, int, int]) -> float:
    return math.sqrt(sum((a - b) ** 2 for a, b in zip(left, right)))


def candidate_colors() -> list[tuple[int, int, int]]:
    levels = (24, 45, 66, 87, 108, 129, 150, 171, 192, 213, 234, 255)
    colors = []
    for r in levels:
        for g in levels:
            for b in levels:
                color = (r, g, b)
                if rgb_distance(color, BLACK) < 64:
                    continue
                if min(rgb_distance(color, WATER), rgb_distance(color, LAVA)) < 20:
                    continue
                colors.append(color)
    return colors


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
            # Quantized mode is more representative of a texture's visual material
            # than a simple average dominated by highlights and black outlines.
            quantized = [(r // 16, g // 16, b // 16) for r, g, b, _ in pixels]
            bucket, _ = Counter(quantized).most_common(1)[0]
            selected = [(r, g, b) for r, g, b, _ in pixels if (r // 16, g // 16, b // 16) == bucket]
            rgb = tuple(round(sum(pixel[i] for pixel in selected) / len(selected)) for i in range(3))
            translucent = any(alpha < 250 for _, _, _, alpha in pixels) or len(pixels) < image.width * image.height
            result = (rgb, translucent, image)
        self.texture_stats[key] = result
        return result


def reference_for_block(assets: VanillaAssets, models: list[str]) -> tuple[tuple[int, int, int], str, str]:
    textures: list[str] = []
    has_geometry = False
    for model in models:
        has_geometry = has_geometry or assets.has_geometry(model)
        textures.extend(assets.resolved_textures(model).values())
    unique = sorted(set(textures))
    usable = [(texture, assets.texture(texture)) for texture in unique]
    usable = [(texture, stat) for texture, stat in usable if stat[2] is not None]
    if not usable:
        return (127, 127, 127), "", "model" if has_geometry else "special_renderer"
    references = [stat[0] for _, stat in usable]
    rgb = tuple(round(sum(value[channel] for value in references) / len(references)) for channel in range(3))
    if not has_geometry:
        return rgb, usable[0][0], "special_renderer"
    translucent = any(stat[1] for _, stat in usable)
    return rgb, usable[0][0], "cutout_or_translucent" if translucent else "opaque_model"


def assign_palette(blocks: list[dict[str, Any]]) -> None:
    fixed = {"water": WATER, "lava": LAVA}
    candidates = candidate_colors()
    variable = [block for block in blocks if block["id"] not in fixed]
    target_lab = [srgb_to_lab(tuple(block["vanilla_rgb"])) for block in variable]
    candidate_lab = [srgb_to_lab(color) for color in candidates]
    import numpy as np

    costs = np.empty((len(variable), len(candidates)), dtype=np.float64)
    for row, target in enumerate(target_lab):
        costs[row, :] = [sum((a - b) ** 2 for a, b in zip(target, candidate)) for candidate in candidate_lab]
        costs[row, :] += np.arange(len(candidates), dtype=np.float64) * 1e-10
    rows, columns = linear_sum_assignment(costs)
    for row, column in zip(rows, columns):
        variable[row]["rgb"] = list(candidates[column])
    for block in blocks:
        if block["id"] in fixed:
            block["rgb"] = list(fixed[block["id"]])
        block["hex"] = "#" + "".join(f"{channel:02X}" for channel in block["rgb"])


def outlined_texture(source: Image.Image | None, color: tuple[int, int, int]) -> Image.Image:
    if source is None:
        source = Image.new("RGBA", (16, 16), (255, 255, 255, 255))
    scale = 2
    source = source.resize((source.width * scale, source.height * scale), Image.Resampling.NEAREST)
    alpha = source.getchannel("A")
    present = alpha.point(lambda value: 255 if value >= 32 else 0)
    dilation = present.filter(ImageFilter.MaxFilter(5))
    erosion = present.filter(ImageFilter.MinFilter(5))
    edge = Image.new("L", present.size)
    edge.putdata([max(0, outer - inner) for outer, inner in zip(dilation.getdata(), erosion.getdata())])
    result = Image.new("RGBA", present.size, (0, 0, 0, 0))
    fill = Image.new("RGBA", present.size, (*color, 255))
    result.paste(fill, mask=present)
    black = Image.new("RGBA", present.size, (0, 0, 0, 255))
    result.paste(black, mask=edge)
    return result


def fluid_texture(size: int, color: tuple[int, int, int], alpha: int, flowing: bool) -> Image.Image:
    image = Image.new("RGBA", (size, size), (*color, alpha))
    draw = ImageDraw.Draw(image)
    width = max(2, size // 16)
    if flowing:
        # The fluid renderer rotates flowing UVs, so this asymmetric chevron is
        # a camera-readable direction cue without changing the fluid ID color.
        draw.line([(size * 0.18, size * 0.72), (size * 0.5, size * 0.28), (size * 0.82, size * 0.72)], fill=(0, 0, 0, 255), width=width)
        draw.line([(size * 0.5, size * 0.28), (size * 0.5, size * 0.88)], fill=(0, 0, 0, 255), width=width)
    else:
        inset = max(3, size // 5)
        draw.rectangle((inset, inset, size - inset - 1, size - inset - 1), outline=(0, 0, 0, 255), width=width)
        draw.line((size // 2, inset, size // 2, size - inset - 1), fill=(0, 0, 0, 255), width=width)
        draw.line((inset, size // 2, size - inset - 1, size // 2), fill=(0, 0, 0, 255), width=width)
    return image


def write_shaders(pack: Path) -> None:
    shader = """#version 330

uniform sampler2D Sampler0;

in vec2 texCoord0;

out vec4 fragColor;

void main() {
    vec4 color = texture(Sampler0, texCoord0);
#ifdef ALPHA_CUTOUT
    if (color.a < ALPHA_CUTOUT) {
        discard;
    }
#endif
    fragColor = color;
}
"""
    write_text(pack / "assets/minecraft/shaders/core/terrain.fsh", shader)
    write_text(pack / "assets/minecraft/shaders/core/block.fsh", shader)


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

    assign_palette(blocks)
    block_by_id = {block["id"]: block for block in blocks}

    write_text(pack / ".nd-vision-generated", f"generator_version={GENERATOR_VERSION}\n")
    write_text(pack / "pack.mcmeta", dump_json({
        "pack": {
            "description": "ND deterministic vision colors for Minecraft 1.21.11",
            "min_format": 75,
            "max_format": 75,
        }
    }))
    icon = Image.new("RGB", (128, 128), WATER)
    icon_draw = ImageDraw.Draw(icon)
    icon_draw.rectangle((0, 0, 127, 127), outline=BLACK, width=12)
    icon_draw.rectangle((31, 31, 96, 96), fill=LAVA, outline=BLACK, width=8)
    icon_draw.ellipse((48, 48, 79, 79), fill=(255, 255, 255), outline=BLACK, width=5)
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
                outlined_texture(source_image, tuple(block["rgb"])).save(output_texture)
            if not generated_textures:
                generated_textures["all"] = f"andy_vision:block/{block_id}/solid"
                output_texture = pack / f"assets/andy_vision/textures/block/{block_id}/solid.png"
                output_texture.parent.mkdir(parents=True, exist_ok=True)
                outlined_texture(None, tuple(block["rgb"])).save(output_texture)

            # Models rendered exclusively through block-entity/special renderers
            # receive a deterministic cube marker. The matching block-entity
            # renderer is suppressed by the BODY mod while vision mode is active.
            if not assets.has_geometry(model_ref) and block_id not in {"water", "lava"}:
                model_copy = {
                    "parent": "minecraft:block/cube_all",
                    "textures": {"all": next(iter(generated_textures.values()))},
                }
                if block["render_class"] == "special_renderer":
                    block["render_class"] = "synthetic_marker"
            else:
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
    write_shaders(pack)
    return blocks


def write_manifest(pack: Path, blocks: list[dict[str, Any]]) -> None:
    manifest = {
        "schema_version": 1,
        "generator_version": GENERATOR_VERSION,
        "minecraft_version": "1.21.11",
        "resource_pack_format": 75,
        "pack_id": PACK_ID,
        "reserved": {
            "boundary": "#000000",
            "water": "#1689D4",
            "lava": "#FF5A00",
        },
        "water_alpha": 0.68,
        "identity": "minecraft block registry id; state remains geometric",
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
      <p class="lede">The deterministic association between rendered color and block registry ID.</p>
    </header>
    <section class="controls" aria-label="Palette controls">
      <label><span>Find a block</span><input id="search" type="search" placeholder="oak, ore, #AABBCC…" autofocus></label>
      <label><span>Render class</span><select id="render-class"><option value="">All classes</option></select></label>
      <output id="count"></output>
    </section>
    <aside class="legend">
      <span><i style="--color:#000"></i>Boundary / motif</span>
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
        draw.rectangle((x + 3, y + 3, x + swatch - 4, y + swatch - 4), fill=tuple(block["rgb"]), outline=BLACK, width=3)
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
    if args.install:
        install_target = args.install.resolve() / PACK_FOLDER
        replace_generated(install_target, lambda staging: shutil.copytree(args.output, staging, dirs_exist_ok=True))
    counts = Counter(block["render_class"] for block in generated_blocks)
    print(f"Generated {len(generated_blocks)} block IDs at {args.output}")
    print("Render classes: " + ", ".join(f"{key}={counts[key]}" for key in sorted(counts)))
    print(f"Palette site: {args.site / 'index.html'}")
    if args.install:
        print(f"Installed BODY-only pack: {args.install.resolve() / PACK_FOLDER}")


if __name__ == "__main__":
    main()
