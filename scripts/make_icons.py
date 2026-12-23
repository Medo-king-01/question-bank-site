"""Generate browser/app icons and compact result mascots from approved artwork.

The 1024x1024 source is src/pwa/icon-source.png. To regenerate:
    python3 -m pip install -r requirements-icons.txt
    python3 scripts/make_icons.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PWA = ROOT / "src" / "pwa"
SOURCE = PWA / "icon-source.png"
TARGETS = {
    "icon-192-v2.png": 192,
    "icon-512-v2.png": 512,
    "favicon-32-v2.png": 32,
    "apple-touch-icon-v2.png": 180,
}
MASCOT_SOURCES = [PWA.parent / "mascot" / f"encouragement-{index}.png" for index in range(1, 5)]
MASCOT_SIZE = (256, 341)
HOME_GUIDE_SOURCE = PWA.parent / "mascot" / "home-guide.png"
HOME_GUIDE_SIZE = (320, 427)


def main() -> None:
    with Image.open(SOURCE) as source:
        if source.size != (1024, 1024):
            raise ValueError(f"expected a 1024x1024 square source, got {source.size}")
        # The uploaded artwork uses transparent pixels for the black backdrop
        # shown in its preview. Composite explicitly so browser/app icon surfaces
        # match that appearance even where transparency is unsupported.
        background = Image.new("RGBA", source.size, (0, 0, 0, 255))
        background.alpha_composite(source.convert("RGBA"))
        source = background.convert("RGB")
        # Retain the full square and its safe margins for maskable app icons.
        for name, size in TARGETS.items():
            icon = source.resize((size, size), Image.Resampling.LANCZOS)
            # This artwork is intentionally limited to reds, white, and black;
            # a compact palette keeps the 512px PWA icons light enough for install.
            icon = icon.quantize(colors=32, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
            icon.save(PWA / name, format="PNG", optimize=True)
            print(f"wrote src/pwa/{name} ({size}x{size})")

    for index, source_path in enumerate(MASCOT_SOURCES, start=1):
        with Image.open(source_path) as source:
            if source.size != (384, 512):
                raise ValueError(f"expected {source_path.name} to be 384x512, got {source.size}")
            mascot = source.convert("RGBA").resize(MASCOT_SIZE, Image.Resampling.LANCZOS)
            output = source_path.with_name(f"encouragement-{index}.webp")
            mascot.save(output, format="WEBP", quality=88, method=6)
            print(f"wrote src/mascot/{output.name} ({MASCOT_SIZE[0]}x{MASCOT_SIZE[1]})")

    with Image.open(HOME_GUIDE_SOURCE) as source:
        if source.size != (384, 512):
            raise ValueError(f"expected {HOME_GUIDE_SOURCE.name} to be 384x512, got {source.size}")
        guide = source.convert("RGBA").resize(HOME_GUIDE_SIZE, Image.Resampling.LANCZOS)
        output = HOME_GUIDE_SOURCE.with_suffix(".webp")
        guide.save(output, format="WEBP", quality=78, method=6)
        print(f"wrote src/mascot/{output.name} ({HOME_GUIDE_SIZE[0]}x{HOME_GUIDE_SIZE[1]})")


if __name__ == "__main__":
    main()
