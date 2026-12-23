"""Draws the extension icon (a gift box with a controller-style D-pad) at several sizes."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
S = 1024
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# Rounded dark tile with a subtle green gradient border.
d.rounded_rectangle([0, 0, S - 1, S - 1], radius=220, fill=(17, 20, 24, 255))
for i in range(28):
    a = int(255 * (1 - i / 28) * 0.55)
    d.rounded_rectangle([i, i, S - 1 - i, S - 1 - i], radius=220 - i, outline=(61, 220, 132, a), width=1)

green = (61, 220, 132, 255)
dark_green = (34, 160, 92, 255)
ink = (17, 20, 24, 255)

# Gift box body + lid.
d.rounded_rectangle([210, 470, 814, 850], radius=46, fill=green)
d.rounded_rectangle([170, 340, 854, 490], radius=46, fill=green)
d.rectangle([210, 470, 814, 505], fill=dark_green)  # shadow under lid
# Ribbon.
d.rectangle([472, 340, 552, 850], fill=ink)
# Bow loops.
d.ellipse([300, 170, 520, 360], outline=green, width=64)
d.ellipse([504, 170, 724, 360], outline=green, width=64)
d.ellipse([462, 290, 562, 370], fill=green)

# D-pad on the box.
cx, cy, arm, w = 340, 680, 70, 44
d.rounded_rectangle([cx - arm, cy - w // 2, cx + arm, cy + w // 2], radius=10, fill=ink)
d.rounded_rectangle([cx - w // 2, cy - arm, cx + w // 2, cy + arm], radius=10, fill=ink)
# Buttons.
for bx, by in [(690, 640), (640, 700), (740, 700), (690, 760)][:2] + [(740, 700)]:
    d.ellipse([bx - 30, by - 30, bx + 30, by + 30], fill=ink)

for size in (16, 32, 48, 128):
    img.resize((size, size), Image.LANCZOS).save(out / f"icon-{size}.png")
print("icons written to", out)

# Store icon (Chrome Web Store, addons.mozilla.org): 128x128 with the artwork at 96x96
# and 16 px of transparent padding on each side, as the Chrome Web Store asks.
if len(sys.argv) > 2:
    store = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    store.paste(img.resize((96, 96), Image.LANCZOS), (16, 16))
    store.save(Path(sys.argv[2]) / "icon-128.png")
    print("store icon written to", sys.argv[2])
