#!/usr/bin/env python3
"""Import the two Kodo Medo HTML decks into editable JSON + local WebP captures.

This is a one-off/maintenance importer, not part of the normal site build.
It requires Pillow only while converting the original embedded JPEG captures:

    python3 scripts/import_practical.py /path/to/Kodo-Medo

The normal `python3 scripts/build_site.py` build has no Pillow dependency.
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import re
import sys
from pathlib import Path
from typing import Any

try:
    from PIL import Image
except ImportError as exc:  # pragma: no cover - exercised only without Pillow
    raise SystemExit("Pillow is required to import captures: python3 -m pip install pillow") from exc

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "practical"
ASSETS = OUT / "assets"

DECKS = (
    (
        "db",
        "قواعد-البيانات.html",
        {
            "id": "db",
            "courseId": "db",
            "title": "قواعد البيانات",
            "deckLabel": "قواعد البيانات",
            "subtitle": "من الصفر إلى أول استعلام SQL",
            "description": "افهم الجداول والعلاقات، ثم طبّق أوامر SQL Server خطوة بخطوة داخل معمل متجر متكامل.",
            "duration": "55–65 دقيقة",
            "software": "SQL Server + SSMS",
            "badge": "SQL Server",
            "artCode": "DB.",
            "artTitle": "نظّم البيانات.\nواطرح السؤال الصحيح.",
            "topics": ["الجداول والعلاقات", "أوامر SQL", "تعديل البيانات بأمان"],
        },
    ),
    (
        "prog",
        "تصميم-البرامج.html",
        {
            "id": "prog",
            "courseId": "prog",
            "title": "تصميم برامج الحاسب الآلي",
            "deckLabel": "تصميم البرامج",
            "subtitle": "Visual Basic وWindows Forms — من الصفر إلى التطبيق",
            "description": "ابدأ من ضغطة زر، ثم ابنِ آلة حاسبة ونماذج تفاعلية باستخدام الشروط والحلقات في Visual Basic.",
            "duration": "65–75 دقيقة",
            "software": "Visual Studio — VB.NET",
            "badge": "Visual Basic",
            "artCode": "VB.\nNET",
            "artTitle": "ابدأ بفكرة.\nوحوّلها لبرنامج.",
            "topics": ["Windows Forms", "الشروط والحلقات", "نماذج تفاعلية"],
        },
    ),
)


def extract_slides(path: Path) -> list[dict[str, Any]]:
    html = path.read_text(encoding="utf-8")
    scripts = re.findall(r"<script[^>]*>(.*?)</script>", html, re.I | re.S)
    if not scripts or "const slides=" not in scripts[-1]:
        raise ValueError(f"could not find const slides= in {path.name}")
    app = scripts[-1]
    start = app.index("const slides=") + len("const slides=")
    slides, _ = json.JSONDecoder().raw_decode(app[start:])
    if not isinstance(slides, list) or not slides:
        raise ValueError(f"empty slide deck in {path.name}")
    return slides


def convert_capture(data_uri: str, target: Path) -> tuple[int, int, int, int]:
    try:
        header, encoded = data_uri.split(",", 1)
        if not header.startswith("data:image/"):
            raise ValueError("not an embedded image")
        raw = base64.b64decode(encoded, validate=True)
        image = Image.open(io.BytesIO(raw))
        image.load()
    except Exception as exc:
        raise ValueError(f"invalid embedded capture for {target.name}: {exc}") from exc

    # Keep the original pixel dimensions: small UI labels must remain readable
    # in the zoom viewer. WebP substantially reduces transfer size versus the
    # original base64 JPEG without downsampling the captures.
    if image.mode not in ("RGB", "RGBA"):
        image = image.convert("RGB")
    buffer = io.BytesIO()
    image.save(buffer, format="WEBP", quality=84, method=6)
    payload = buffer.getvalue()
    target.write_bytes(payload)
    return image.width, image.height, len(raw), len(payload)


def import_deck(source_dir: Path, deck_id: str, filename: str, metadata: dict[str, Any]) -> tuple[int, int, int]:
    slides = extract_slides(source_dir / filename)
    original_bytes = 0
    optimized_bytes = 0
    for slide_index, slide in enumerate(slides, 1):
        photos = slide.get("photos") or []
        for photo_index, photo in enumerate(photos, 1):
            name = f"{deck_id}-{slide_index:02d}-{photo_index:02d}.webp"
            width, height, before, after = convert_capture(photo["src"], ASSETS / name)
            original_bytes += before
            optimized_bytes += after
            photo["src"] = f"src/practical/assets/{name}"
            photo["width"] = width
            photo["height"] = height

    deck = {
        **metadata,
        "version": 1,
        "department": "نظم المعلومات الأعمال",
        "slides": slides,
    }
    target = OUT / f"{deck_id}.json"
    target.write_text(json.dumps(deck, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return len(slides), original_bytes, optimized_bytes


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_dir", type=Path, help="Extracted Kodo-Medo folder containing the two HTML decks")
    args = parser.parse_args()
    if not args.source_dir.is_dir():
        parser.error(f"source folder does not exist: {args.source_dir}")

    ASSETS.mkdir(parents=True, exist_ok=True)
    expected = {f"{deck_id}-{si:02d}-{pi:02d}.webp" for deck_id, _, _ in DECKS for si in range(1, 40) for pi in range(1, 6)}
    total_before = total_after = 0
    for deck_id, filename, metadata in DECKS:
        count, before, after = import_deck(args.source_dir, deck_id, filename, metadata)
        total_before += before
        total_after += after
        print(f"{deck_id}: {count} slides — captures {before / 1024:.0f} KB -> {after / 1024:.0f} KB")

    # Remove stale captures from an earlier import, but never touch unrelated files.
    current = {
        photo["src"].rsplit("/", 1)[-1]
        for deck_id, _, _ in DECKS
        for slide in json.loads((OUT / f"{deck_id}.json").read_text(encoding="utf-8"))["slides"]
        for photo in (slide.get("photos") or [])
    }
    for old in ASSETS.glob("*.webp"):
        if old.name in expected and old.name not in current:
            old.unlink()
    print(f"total captures: {total_before / 1024:.0f} KB -> {total_after / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
