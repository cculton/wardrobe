#!/usr/bin/env python3
"""Estimate an item's main color from its photo, as a hex code.

Usage:  python3 scripts/photo_hex.py <item-id> [<item-id> ...]
        python3 scripts/photo_hex.py --all        # every item with a photo but no "hex"
        python3 scripts/photo_hex.py --all --write   # also save into the data file
        Activewear: use its ids (a001), or add --active to --all

How: removes the white background (flood fill from the edges), groups the remaining
pixels into 4 colors, and returns the largest group. Patterned items and watches get the average color instead (their overall tone). It's an estimate: if it looks
wrong next to the photo, set "hex" by hand. Requires Pillow only.
"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent.parent

def _px(im):
    return list(im.get_flattened_data()) if hasattr(im, "get_flattened_data") else list(im.getdata())

def photo_hex(path, mean=False):
    im = Image.open(path).convert("RGB")
    im.thumbnail((240, 240))
    W, H = im.size
    # mark the background: near-white pixels connected to the border
    marker = (255, 0, 255)
    bg = im.copy()
    for x, y in [(0, 0), (W - 1, 0), (0, H - 1), (W - 1, H - 1), (W // 2, 0), (W // 2, H - 1), (0, H // 2), (W - 1, H // 2)]:
        if min(bg.getpixel((x, y))) > 228:
            ImageDraw.floodfill(bg, (x, y), marker, thresh=22)
    px = [p for p, q in zip(_px(im), _px(bg)) if q != marker]
    if len(px) < 200:  # nothing found: fall back to everything that isn't pure white
        px = [p for p in _px(im) if min(p) < 250] or _px(im)
    if mean:  # patterned items and watches: overall tone, not one color
        n = len(px); r, g, b = (round(sum(c[k] for c in px) / n) for k in range(3))
        return f"#{r:02x}{g:02x}{b:02x}"
    strip = Image.new("RGB", (len(px), 1)); strip.putdata(px)
    q = strip.quantize(colors=4, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()
    count, idx = max(q.getcolors())
    r, g, b = pal[idx * 3: idx * 3 + 3]
    return f"#{r:02x}{g:02x}{b:02x}"

if __name__ == "__main__":
    args = sys.argv[1:]
    if not args: sys.exit(__doc__)
    active = "--active" in args or any(a[:1] == "a" for a in args)   # a001-style ids live in activewear.json
    data_path = root / "data" / ("activewear.json" if active else "wardrobe.json")
    data = json.loads(data_path.read_text())
    items = {i["id"]: i for i in data["items"]}
    ids = [i["id"] for i in data["items"] if i.get("photo") and not i.get("hex")] if "--all" in args else [a for a in args if not a.startswith("--")]
    for i in ids:
        it = items[i]
        if not it.get("photo"): print(i, "no photo"); continue
        h = photo_hex(root / it["photo"], mean=bool(it.get("pattern")) or it.get("slot", it.get("type")) == "watch")
        print(i, h, it["brand"], it["name"], "|", it["color"])
        if "--write" in args: it["hex"] = h
    if "--write" in args:
        data_path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n")
