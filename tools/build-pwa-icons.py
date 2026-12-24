#!/usr/bin/env python3
"""Build matching transparent and maskable PWA icons from the approved brand art.

Usage: python3 tools/build-pwa-icons.py
Requires Pillow. Keep the source art and manifest background color in one place.
"""

import json
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw


ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "resources" / "brand"
SOURCE = BRAND / "listen-speak-read-512.png"
VERSION = "v4"
SIZES = (192, 512)
# The source artwork's hands, book, face, and speech bubble all fit in the
# central 40%-radius safe circle at this scale. Both icon roles share this layer.
ART_FRACTION = 0.68
CORNER_FRACTION = 0.28
SAFE_RADIUS_FRACTION = 0.395


def make_icons(size: int, source: Image.Image, background: tuple[int, int, int]) -> None:
    art_size = round(size * ART_FRACTION)
    inset = (size - art_size) // 2
    artwork = source.resize((art_size, art_size), Image.Resampling.LANCZOS)

    # Supersample the edge to keep the transparent variant clean at 192 px.
    scale = 4
    mask = Image.new("L", (art_size * scale, art_size * scale), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle(
        (0, 0, art_size * scale - 1, art_size * scale - 1),
        radius=round(art_size * CORNER_FRACTION * scale),
        fill=255,
    )
    safe_circle = Image.new("L", mask.size, 0)
    center = art_size * scale / 2
    radius = size * SAFE_RADIUS_FRACTION * scale
    ImageDraw.Draw(safe_circle).ellipse(
        (center - radius, center - radius, center + radius, center + radius),
        fill=255,
    )
    mask = ImageChops.darker(mask, safe_circle)
    mask = mask.resize((art_size, art_size), Image.Resampling.LANCZOS)
    artwork.putalpha(mask)

    transparent = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    transparent.alpha_composite(artwork, (inset, inset))
    # LANCZOS may leave tiny nonzero alpha just outside the supersampled
    # circle. Enforce the safe boundary on the final canvas too.
    final_safe_circle = Image.new("L", (size, size), 0)
    final_center = size / 2
    final_radius = size * SAFE_RADIUS_FRACTION
    ImageDraw.Draw(final_safe_circle).ellipse(
        (
            final_center - final_radius,
            final_center - final_radius,
            final_center + final_radius,
            final_center + final_radius,
        ),
        fill=255,
    )
    transparent.putalpha(ImageChops.darker(transparent.getchannel("A"), final_safe_circle))
    transparent.save(BRAND / f"listen-speak-read-any-{size}-{VERSION}.png", optimize=True)

    maskable = Image.new("RGBA", (size, size), (*background, 255))
    maskable.alpha_composite(transparent)
    maskable.save(BRAND / f"listen-speak-read-maskable-{size}-{VERSION}.png", optimize=True)


def main() -> None:
    manifest = json.loads((ROOT / "manifest.webmanifest").read_text())
    background = tuple(bytes.fromhex(manifest["background_color"].removeprefix("#")))
    if len(background) != 3:
        raise ValueError("Manifest background_color must be a 6-digit hex color")
    with Image.open(SOURCE) as image:
        source = image.convert("RGBA")
    for size in SIZES:
        make_icons(size, source, background)


if __name__ == "__main__":
    main()
