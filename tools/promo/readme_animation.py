"""Makes the README's animation (docs/brand/promo.webp) from the promo video's frames.

Usage: python3 tools/promo/readme_animation.py <render.cjs's out folder>
GitHub's README can't play a video file from the repository, but it shows animated images.
"""
import sys
from pathlib import Path
from PIL import Image

frames = Path(sys.argv[1]) / "frames"
out = Path(__file__).resolve().parent.parent.parent / "docs" / "brand" / "promo.webp"
STEP = 3  # 30 frames a second in, 10 out
# From the magpie's landing to the end of the claims.
images = [Image.open(frames / f"{n}.jpg").convert("RGB").resize((720, 405), Image.LANCZOS) for n in range(int(6.8 * 30), int(17.4 * 30), STEP)]
images[0].save(out, save_all=True, append_images=images[1:], duration=1000 * STEP // 30, loop=0, quality=62, method=4)
print(f"wrote {out} ({out.stat().st_size / 1e6:.1f} MB, {len(images)} frames)")
