#!/usr/bin/env python3
"""Convert any image into the site's photo format: images/<id>.webp

Usage:  python3 scripts/add_photo.py <item-id> <path-to-image>
        python3 scripts/add_photo.py 103 ~/Downloads/new-boots.jpg

- Fits the image inside 720x900 (never upscales), flattens transparency onto white,
  saves WebP quality 82 to images/<id>.webp, overwriting any existing file.
- Prints the value to put in the item's "photo" field.
Requires Pillow (pip install pillow). AVIF/JPEG XL sources also need pillow-avif-plugin / pillow-jxl-plugin.
"""
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    sys.exit("Pillow is required: pip install pillow")
for plugin in ("pillow_avif", "pillow_jxl"):
    try:
        __import__(plugin)
    except ImportError:
        pass

if len(sys.argv) != 3:
    sys.exit(__doc__)
item_id, src = sys.argv[1], Path(sys.argv[2]).expanduser()
if not (item_id.isdigit() and len(item_id) >= 3) and not (item_id.startswith("c") and item_id[1:].isalnum()):
    sys.exit(f"'{item_id}' doesn't look like an item id (e.g. 103)")
root = Path(__file__).resolve().parent.parent
out = root / "images" / f"{item_id}.webp"

im = Image.open(src)
if im.mode in ("RGBA", "LA", "P"):
    im = im.convert("RGBA")
    bg = Image.new("RGB", im.size, (255, 255, 255))
    bg.paste(im, mask=im.split()[-1])
    im = bg
else:
    im = im.convert("RGB")
im.thumbnail((720, 900))
im.save(out, "WEBP", quality=82)
print(f'images/{item_id}.webp  ({im.width}x{im.height}, {out.stat().st_size // 1024} KB)')
print(f'Set the item\'s "photo" to "images/{item_id}.webp"')
