#!/usr/bin/env python3
"""Validate generated ND vision-pack structure and identity invariants."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image


def checksum(root: Path) -> str:
    digest = hashlib.sha256()
    for path in sorted(item for item in root.rglob("*") if item.is_file() and item.name != "pack.sha256"):
        digest.update(path.relative_to(root).as_posix().encode("utf-8") + b"\0")
        digest.update(path.read_bytes())
    return digest.hexdigest()


def main() -> None:
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser()
    parser.add_argument("--pack", type=Path, default=root / "generated/nd-vision-1.21.11")
    parser.add_argument("--installed", type=Path)
    args = parser.parse_args()
    pack = args.pack.resolve()
    manifest = json.loads((pack / "palette.json").read_text(encoding="utf-8"))
    blocks = manifest["blocks"]
    ids = [block["id"] for block in blocks]
    colors = [block["hex"] for block in blocks]
    assert len(ids) >= 1100, f"expected the complete 1.21.11 blockstate set, got {len(ids)}"
    assert len(ids) == len(set(ids)), "duplicate block ids"
    assert len(colors) == len(set(colors)), "duplicate identity colors"
    assert "#000000" not in colors, "boundary black cannot be a block identity"
    assert next(block for block in blocks if block["id"] == "water")["hex"] == "#1689D4"
    assert next(block for block in blocks if block["id"] == "lava")["hex"] == "#FF5A00"
    visible = [block for block in blocks if block["render_class"] != "non_visible"]
    for block in visible:
        assert (pack / f"assets/minecraft/blockstates/{block['id']}.json").is_file(), block["id"]
    for name in ("water_still", "water_flow", "lava_still", "lava_flow"):
        image = Image.open(pack / f"assets/minecraft/textures/block/{name}.png")
        assert image.mode == "RGBA"
    actual = checksum(pack)
    expected = (pack / "pack.sha256").read_text(encoding="utf-8").strip()
    assert actual == expected, "pack checksum mismatch"
    if args.installed:
        installed = args.installed.resolve()
        assert checksum(installed) == actual, "installed BODY pack differs from canonical generated pack"
    print(f"PASS: {len(blocks)} unique block IDs, {len(visible)} visible encodings, checksum {actual}")


if __name__ == "__main__":
    main()
