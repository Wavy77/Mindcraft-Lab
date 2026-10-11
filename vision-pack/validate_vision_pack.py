#!/usr/bin/env python3
"""Validate generated simplified surfaces and retained blockstate geometry."""

from __future__ import annotations

import argparse
import hashlib
import json
import zipfile
from pathlib import Path

from PIL import Image


def checksum(root: Path) -> str:
    digest = hashlib.sha256()
    for path in sorted(item for item in root.rglob("*") if item.is_file() and item.name != "pack.sha256"):
        digest.update(path.relative_to(root).as_posix().encode("utf-8") + b"\0")
        digest.update(path.read_bytes())
    return digest.hexdigest()


def shape_without_models(value):
    if isinstance(value, dict):
        return {key: "<model>" if key == "model" else shape_without_models(item) for key, item in value.items()}
    if isinstance(value, list):
        return [shape_without_models(item) for item in value]
    return value


def main() -> None:
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser()
    parser.add_argument("--pack", type=Path, default=root / "generated/nd-vision-1.21.11")
    parser.add_argument("--installed", type=Path)
    parser.add_argument("--client-jar", type=Path, default=Path.home() / "Library/Application Support/minecraft/versions/1.21.11/1.21.11.jar")
    args = parser.parse_args()
    pack = args.pack.resolve()
    manifest = json.loads((pack / "palette.json").read_text(encoding="utf-8"))
    blocks = manifest["blocks"]
    ids = [block["id"] for block in blocks]
    assert len(ids) >= 1100, f"expected the complete 1.21.11 blockstate set, got {len(ids)}"
    assert len(ids) == len(set(ids)), "duplicate block ids"
    assert next(block for block in blocks if block["id"] == "water")["hex"] == "#1689D4"
    assert next(block for block in blocks if block["id"] == "lava")["hex"] == "#FF5A00"
    visible = [block for block in blocks if block["render_class"] != "non_visible"]
    for block in visible:
        assert (pack / f"assets/minecraft/blockstates/{block['id']}.json").is_file(), block["id"]
    with zipfile.ZipFile(args.client_jar) as vanilla:
        for block in visible:
            path = f"assets/minecraft/blockstates/{block['id']}.json"
            original = json.loads(vanilla.read(path))
            simplified = json.loads((pack / path).read_text(encoding="utf-8"))
            assert shape_without_models(original) == shape_without_models(simplified), f"blockstate geometry changed: {block['id']}"
        models_root = pack / "assets/andy_vision/models/block"
        for generated in models_root.rglob("*.json"):
            relative = generated.relative_to(models_root)
            # Generated folders add the block ID before the original model path.
            vanilla_path = "assets/minecraft/models/block/" + Path(*relative.parts[1:]).as_posix()
            original = json.loads(vanilla.read(vanilla_path))
            simplified = json.loads(generated.read_text(encoding="utf-8"))
            original.pop("textures", None)
            simplified.pop("textures", None)
            assert original == simplified, f"model shape changed: {relative}"
    for name in ("water_still", "water_flow", "lava_still", "lava_flow"):
        image = Image.open(pack / f"assets/minecraft/textures/block/{name}.png")
        assert image.mode == "RGBA"
        assert len(set(image.getdata())) == 1, f"fluid pattern remains: {name}"
    sample_ids = ("stone", "dirt", "oak_log", "oak_leaves", "grass_block", "sand", "cobblestone")
    for block_id in sample_ids:
        textures = list((pack / f"assets/andy_vision/textures/block/{block_id}").glob("*.png"))
        assert textures, f"no generated texture for {block_id}"
        for path in textures:
            image = Image.open(path).convert("RGBA")
            assert len({pixel[:3] for pixel in image.getdata() if pixel[3]}) <= 1, f"pattern remains: {path}"
    entity_root = pack / "assets/minecraft/textures/entity"
    for folder in ("chest", "bed", "signs", "shulker", "banner"):
        textures = list((entity_root / folder).glob("*.png"))
        assert textures, f"missing simplified block-entity textures: {folder}"
        for path in textures:
            image = Image.open(path).convert("RGBA")
            assert len({pixel[:3] for pixel in image.getdata() if pixel[3]}) <= 1, f"block-entity pattern remains: {path}"
    pattern = Image.open(entity_root / "banner/stripe_middle.png").convert("RGBA")
    assert not any(pixel[3] for pixel in pattern.getdata()), "banner motif remains"
    assert not (pack / "assets/minecraft/shaders/core/terrain.fsh").exists(), "legacy shader override remains"
    actual = checksum(pack)
    expected = (pack / "pack.sha256").read_text(encoding="utf-8").strip()
    assert actual == expected, "pack checksum mismatch"
    if args.installed:
        installed = args.installed.resolve()
        assert checksum(installed) == actual, "installed BODY pack differs from canonical generated pack"
    print(f"PASS: {len(blocks)} block IDs, {len(visible)} visible models, flat sampled textures, checksum {actual}")


if __name__ == "__main__":
    main()
