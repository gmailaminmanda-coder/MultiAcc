#!/usr/bin/env python3
"""Generate MultiAcc PNG/ICO icons without committing binary assets."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "src-tauri" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

def draw(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=size // 5, fill=(45, 212, 191, 255))
    width = max(3, size // 14)
    x1, y1, x2, y2, mid = size * .24, size * .26, size * .76, size * .74, size * .5
    d.line([(x1, y2), (x1, y1), (mid, size * .52), (x2, y1), (x2, y2)],
           fill=(6, 35, 31, 255), width=width, joint="curve")
    return img

for size, name in [(32, "32x32.png"), (128, "128x128.png"), (256, "128x128@2x.png"), (512, "icon.png")]:
    draw(size).save(OUT / name)

draw(512).save(OUT / "icon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print(f"Icons generated in {OUT}")
