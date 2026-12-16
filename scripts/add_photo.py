#!/usr/bin/env python3
"""Convert any image into the site's photo format: images/<id>.webp

Usage:  python3 scripts/add_photo.py <item-id> <path-to-image>
        python3 scripts/add_photo.py 103 ~/Downloads/new-boots.jpg
        python3 scripts/add_photo.py --all      # re-frame every photo already in images/

Every photo gets the same framing so the closet grid looks consistent:
- flattens transparency onto white
- trims the plain background around the garment (detected from the image border)
- scales the garment so its longer side is 640 px and centers it on a 720x720 white square
- saves WebP quality 82 to images/<id>.webp, overwriting any existing file

Prints the value to put in the item's "photo" field.
Requires Pillow (pip install pillow). AVIF/JPEG XL sources also need pillow-avif-plugin / pillow-jxl-plugin.
"""
import sys
from pathlib import Path

try:
    from PIL import Image, ImageChops, ImageFilter, ImageOps
except ImportError:
    sys.exit("Pillow is required: pip install pillow")
for plugin in ("pillow_avif", "pillow_jxl"):
    try:
        __import__(plugin)
    except ImportError:
        pass
try:  # iPhone photos (pip install pillow-heif)
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass

CANVAS, BOX, TOL = 720, 640, 24
root = Path(__file__).resolve().parent.parent


def flatten(im):
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        return bg
    return im.convert("RGB")


def border_color(im):
    w, h = im.size
    px = im.load()
    pts = [(x, y) for x in range(0, w, max(1, w // 40)) for y in (0, h - 1)] + \
          [(x, y) for y in range(0, h, max(1, h // 40)) for x in (0, w - 1)]
    cols = sorted(px[p] for p in pts)
    return cols[len(cols) // 2]


def frame(im):
    im = flatten(im)
    bg = border_color(im)
    diff = ImageChops.difference(im, Image.new("RGB", im.size, bg)).convert("L")
    mask = diff.point(lambda p: 255 if p > TOL else 0).filter(ImageFilter.MedianFilter(3))
    box = mask.getbbox()
    if box:
        pad = 4
        box = (max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad))
        im = im.crop(box)
    s = BOX / max(im.size)
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    out = Image.new("RGB", (CANVAS, CANVAS), bg if min(bg) < 235 else (255, 255, 255))
    out.paste(im, ((CANVAS - im.width) // 2, (CANVAS - im.height) // 2))
    return out


def save(item_id, src):
    out = root / "images" / f"{item_id}.webp"
    im = frame(ImageOps.exif_transpose(Image.open(src)))   # phone photos store their rotation separately
    im.save(out, "WEBP", quality=82)
    return out, im


if __name__ == "__main__":
    if len(sys.argv) == 2 and sys.argv[1] == "--all":
        import json
        data_path = root / "data" / "wardrobe.json"
        data = json.loads(data_path.read_text(encoding="utf-8"))
        for it in data["items"]:
            if not it.get("photo"):
                continue
            src = root / it["photo"]
            if not src.exists():
                print(f"{it['id']}: missing {it['photo']}")
                continue
            out, im = save(it["id"], src)
            new = f"images/{it['id']}.webp"
            if src.resolve() != out.resolve():
                src.unlink()
            it["photo"] = new
            print(f"{it['id']}: {new}")
        data_path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        sys.exit(0)

    if len(sys.argv) != 3:
        sys.exit(__doc__)
    item_id, src = sys.argv[1], Path(sys.argv[2]).expanduser()
    if not (item_id.isdigit() and len(item_id) >= 3) and not (item_id[:1] in ("a", "c") and item_id[1:].isalnum()):
        sys.exit(f"'{item_id}' doesn't look like an item id (e.g. 103, or a001 for activewear)")
    out, im = save(item_id, src)
    print(f'images/{item_id}.webp  ({im.width}x{im.height}, {out.stat().st_size // 1024} KB)')
    print(f'Set the item\'s "photo" to "images/{item_id}.webp"')
