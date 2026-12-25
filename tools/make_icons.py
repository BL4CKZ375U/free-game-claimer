"""Draws the extension icon (a magpie carrying a coin with a controller's D-pad) at several sizes."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
S = 1024
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

green = (61, 220, 132, 255)
ink = (17, 20, 24, 255)
white = (255, 255, 255, 255)
teal = (22, 122, 92, 255)
gold = (255, 200, 60, 255)


def curve(points, steps=40):
    """A closed smooth outline (Catmull-Rom) through the points."""
    n = len(points)
    line = []
    for i in range(n):
        p0, p1, p2, p3 = (points[(i + k - 1) % n] for k in range(4))
        for s in range(steps):
            t = s / steps
            line.append(tuple(
                0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3)
                for a, b, c, e in zip(p0, p1, p2, p3)))
    return line


# Green tile, so the black bird stands out on light and dark toolbars.
d.rounded_rectangle([0, 0, S - 1, S - 1], radius=220, fill=green)

# Long tail, legs, then the body with its white belly.
d.polygon([(400, 560), (500, 690), (170, 930), (90, 850)], fill=ink)
for x in (500, 590):
    d.line([(x, 760), (x + 20, 905)], fill=ink, width=34)
d.polygon(curve([(300, 640), (400, 440), (540, 300), (720, 380), (740, 560), (640, 740), (470, 800), (340, 760)]), fill=ink)
d.polygon(curve([(500, 690), (640, 600), (728, 500), (735, 610), (650, 745), (520, 797), (440, 780)]), fill=white)
# Head and beak.
d.ellipse([480, 130, 760, 410], fill=ink)
d.polygon([(715, 205), (900, 285), (725, 345)], fill=ink)
d.ellipse([630, 215, 690, 275], fill=white)
# Wing: a white shoulder and a dark green sheen.
d.polygon(curve([(420, 480), (540, 430), (580, 520), (500, 610), (400, 600)]), fill=white)
d.polygon(curve([(395, 560), (500, 575), (440, 690), (260, 790), (290, 670)]), fill=teal)

# The loot: a gold coin with a D-pad on it, held in the beak.
cx, cy, r, arm, w = 838, 412, 128, 74, 48
d.ellipse([cx - r - 14, cy - r - 14, cx + r + 14, cy + r + 14], fill=green)
d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=gold)
d.rounded_rectangle([cx - arm, cy - w // 2, cx + arm, cy + w // 2], radius=10, fill=ink)
d.rounded_rectangle([cx - w // 2, cy - arm, cx + w // 2, cy + arm], radius=10, fill=ink)
d.polygon([(715, 205), (900, 285), (725, 345)], fill=ink)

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
