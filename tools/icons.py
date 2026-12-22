"""Draws the extension's icons: a browser tab with sound coming out of it."""
from pathlib import Path
from PIL import Image, ImageDraw

S = 1024
img = Image.new("RGBA", (S, S))
d = ImageDraw.Draw(img)
d.rounded_rectangle((40, 40, S - 40, S - 40), 210, fill="#17201d")
d.rounded_rectangle((170, 300, 470, 480), 60, fill="#f2b84b")
d.rounded_rectangle((170, 400, 560, 730), 50, fill="#f2b84b")
for r in (130, 250):
    d.arc((560 - r + 60, 565 - r, 560 + r + 60, 565 + r), -52, 52, fill="#edf3ee", width=62)
out = Path(__file__).parent.parent / "extension" / "icons"
for size in (16, 48, 128):
    img.resize((size, size), Image.LANCZOS).save(out / f"{size}.png")
