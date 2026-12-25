"""Makes the extension and store icons from the logo in docs/brand/.

48 px and up use the whole head. The toolbar sizes use a close-up without the crown,
because at 16 px the crown and stars are only noise.
Usage: python3 tools/make_icons.py src/icons [docs/store]
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

BRAND = Path(__file__).resolve().parent.parent / "docs" / "brand"
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
head = Image.open(BRAND / "head.png").convert("RGBA")


def rounded(img, share):
    """The image with transparent rounded corners; share is the radius as a part of the width."""
    w, h = img.size
    mask = Image.new("L", (w * 4, h * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w * 4 - 1, h * 4 - 1], radius=int(share * w * 4), fill=255)
    img = img.copy()
    img.putalpha(mask.resize((w, h), Image.LANCZOS))
    return img


# Eye, beak and gem.
close_up = rounded(head.crop((147, 149, 471, 473)), 0.2)

for size, art in ((16, close_up), (32, close_up), (48, head), (128, head)):
    art.resize((size, size), Image.LANCZOS).save(out / f"icon-{size}.png", optimize=True)
print("icons written to", out)

# Store icon (Chrome Web Store, addons.mozilla.org): 128x128 with the artwork at 96x96
# and 16 px of transparent padding on each side, as the Chrome Web Store asks.
if len(sys.argv) > 2:
    store = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    store.paste(head.resize((96, 96), Image.LANCZOS), (16, 16))
    store.save(Path(sys.argv[2]) / "icon-128.png", optimize=True)
    print("store icon written to", sys.argv[2])
