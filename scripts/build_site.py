#!/usr/bin/env python3
"""Build the static GitHub Pages site from modular source files.

Usage (unchanged):
    python3 scripts/build_site.py

The question-bank shell is one self-contained HTML file. Practical deck
metadata is embedded too, while each deck's slides and lab captures remain
same-origin lazy assets. No browser framework, backend, npm build tool, or
third-party runtime request is introduced.
"""
from __future__ import annotations

import base64
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any, Sequence

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
PWA = SRC / "pwa"
# Order is part of the build contract. CSS layers are assembled from tokens to
# components, then responsive overrides. JavaScript fragments share one classic
# script scope; declaration order preserves the original app initialization.
STYLE_SOURCES = (
    "styles/tokens.css",
    "styles/base.css",
    "styles/home.css",
    "styles/study.css",
    "styles/insights.css",
    "styles/practical.css",
    "styles/shell.css",
    "styles/responsive.css",
    "styles/polish.css",
    "styles/alignment.css",
)
SCRIPT_SOURCES = (
    "js/00-core.js",
    "js/10-progress.js",
    "js/20-question-services.js",
    "js/30-session-state.js",
    "js/40-navigation-catalog.js",
    "js/45-practical.js",
    "js/46-practical-decks.js",
    "js/47-practical-reader.js",
    "js/50-quiz-engine.js",
    "js/60-analytics-ui.js",
    "js/70-question-results.js",
    "js/80-keyboard-pwa.js",
)
FIGURE_KEYS = ("1", "2", "3", "db1")
FONT_SOURCES = ("fonts/cairo-arabic.woff2", "fonts/cairo-latin.woff2")
# Heavy lab captures are deliberately lazy-loaded instead of inflating the
# installable shell. The JSON is canonical; build emits one classic script per
# deck inside src/, which GitHub Pages already publishes and the SW caches on use.
PRACTICAL_SOURCES = ("practical/db.json", "practical/prog.json")
PRACTICAL_KINDS = {"", "cover", "photo", "diagram", "end"}
PRACTICAL_DEMOS = {None, "table", "sql", "welcome", "calc", "grade", "profile"}


class BuildError(Exception):
    """A clear, actionable input or template problem."""


def read_text(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except OSError as exc:
        raise BuildError(f"required source file is missing or unreadable: {path.relative_to(ROOT)} ({exc})") from exc


def read_json(path: Path) -> Any:
    try:
        return json.loads(read_text(path))
    except json.JSONDecodeError as exc:
        raise BuildError(f"invalid JSON in {path.relative_to(ROOT)} at line {exc.lineno}, column {exc.colno}: {exc.msg}") from exc


def validate_data(data: Any) -> int:
    """Validate the runtime schema before embedding any untrusted bank data."""
    if not isinstance(data, list) or not data:
        raise BuildError("src/data.json must contain a non-empty list of course objects")

    course_ids: set[str] = set()
    question_ids: set[str] = set()
    question_count = 0
    for ci, course in enumerate(data):
        where = f"course[{ci}]"
        if not isinstance(course, dict):
            raise BuildError(f"{where} must be an object")
        cid, title = course.get("id"), course.get("title")
        if not isinstance(cid, str) or not cid.strip():
            raise BuildError(f"{where}.id must be a non-empty string")
        if cid in course_ids:
            raise BuildError(f"duplicate course id: {cid}")
        course_ids.add(cid)
        if not isinstance(title, str) or not title.strip():
            raise BuildError(f"{where}.title must be a non-empty string")
        # F5: a course colour lands in an inline style attribute; anything but
        # a plain #RRGGBB hex value is rejected rather than escaped after the fact.
        color = course.get("color")
        if color is not None and (not isinstance(color, str) or not re.fullmatch(r"#[0-9A-Fa-f]{6}", color)):
            raise BuildError(f"{where}.color must be a #RRGGBB hex value when present")
        sections = course.get("sections")
        if not isinstance(sections, list):
            raise BuildError(f"{where}.sections must be a list (use [] for a course awaiting questions)")
        # An empty section list is an intentional catalog-only state while new
        # exam content is being prepared. Existing section/question schema is
        # unchanged as soon as content is supplied.
        section_ids: set[str] = set()
        for si, section in enumerate(sections):
            sw = f"{cid}.sections[{si}]"
            if not isinstance(section, dict):
                raise BuildError(f"{sw} must be an object")
            sid, title, stype = section.get("id"), section.get("title"), section.get("type")
            if not isinstance(sid, str) or not sid.strip():
                raise BuildError(f"{sw}.id must be a non-empty string")
            if sid in section_ids:
                raise BuildError(f"duplicate section id in course {cid}: {sid}")
            section_ids.add(sid)
            if not isinstance(title, str) or not title.strip():
                raise BuildError(f"{sw}.title must be a non-empty string")
            if stype not in ("mcq", "tf"):
                raise BuildError(f"{sw}.type must be 'mcq' or 'tf'")
            questions = section.get("questions")
            if not isinstance(questions, list) or not questions:
                raise BuildError(f"{sw}.questions must be a non-empty list")
            for qi, question in enumerate(questions):
                qw = f"{sw}.questions[{qi}]"
                if not isinstance(question, dict):
                    raise BuildError(f"{qw} must be an object")
                qid, stem, answer = question.get("id"), question.get("q"), question.get("ans")
                if not isinstance(qid, str) or not qid.strip():
                    raise BuildError(f"{qw}.id must be a non-empty string")
                if qid in question_ids:
                    raise BuildError(f"duplicate question id: {qid}")
                question_ids.add(qid)
                if not isinstance(stem, str) or not stem.strip():
                    raise BuildError(f"{qw}.q must be a non-empty string")
                # F5: note/fig were previously unchecked — a non-string note or
                # an unknown figure key built fine and failed silently at runtime.
                note = question.get("note")
                if note is not None and not isinstance(note, str):
                    raise BuildError(f"{qw}.note must be a string when present")
                fig = question.get("fig")
                if fig is not None and fig not in FIGURE_KEYS:
                    raise BuildError(f"{qw}.fig must be one of {', '.join(FIGURE_KEYS)} when present")
                if stype == "mcq":
                    options = question.get("options")
                    if not isinstance(options, list) or len(options) < 2:
                        raise BuildError(f"{qw}.options must contain at least two choices")
                    if any(not isinstance(option, str) or not option.strip() for option in options):
                        raise BuildError(f"{qw}.options contains an empty or non-string choice")
                    if len(set(options)) != len(options):
                        raise BuildError(f"{qw}.options must not contain duplicates")
                    if isinstance(answer, bool) or not isinstance(answer, int) or not 0 <= answer < len(options):
                        raise BuildError(f"{qw}.ans must be an integer index within options")
                elif not isinstance(answer, bool):
                    raise BuildError(f"{qw}.ans must be a boolean for true/false questions")
                question_count += 1
    return question_count


def load_practical_decks(course_ids: set[str]) -> tuple[list[dict[str, Any]], list[tuple[Path, str]], list[Path]]:
    """Validate practical decks and prepare lazy scripts + lightweight metadata.

    Only deck metadata enters index.html. Slides and WebP lab captures stay in
    same-origin files under src/practical/, loaded when a student opens a deck.
    """
    manifest: list[dict[str, Any]] = []
    scripts: list[tuple[Path, str]] = []
    capture_paths: list[Path] = []
    deck_ids: set[str] = set()
    assets_root = (SRC / "practical" / "assets").resolve()

    for relative in PRACTICAL_SOURCES:
        deck = read_json(SRC / relative)
        where = f"src/{relative}"
        if not isinstance(deck, dict):
            raise BuildError(f"{where} must contain a deck object")
        deck_id = deck.get("id")
        course_id = deck.get("courseId")
        if not isinstance(deck_id, str) or not re.fullmatch(r"[a-z][a-z0-9-]*", deck_id):
            raise BuildError(f"{where}.id must be a stable lowercase identifier")
        if deck_id in deck_ids:
            raise BuildError(f"duplicate practical deck id: {deck_id}")
        deck_ids.add(deck_id)
        if course_id not in course_ids:
            raise BuildError(f"{where}.courseId does not match a course: {course_id}")
        for key in ("title", "deckLabel", "subtitle", "description", "duration", "software", "badge", "artCode", "artTitle", "department"):
            if not isinstance(deck.get(key), str) or not deck[key].strip():
                raise BuildError(f"{where}.{key} must be a non-empty string")
        topics = deck.get("topics")
        if not isinstance(topics, list) or not topics or any(not isinstance(t, str) or not t.strip() for t in topics):
            raise BuildError(f"{where}.topics must be a non-empty string list")
        slides = deck.get("slides")
        if not isinstance(slides, list) or not slides:
            raise BuildError(f"{where}.slides must be a non-empty list")

        photo_count = quiz_count = demo_count = 0
        for index, slide in enumerate(slides):
            sw = f"{where}.slides[{index}]"
            if not isinstance(slide, dict):
                raise BuildError(f"{sw} must be an object")
            for key in ("title", "desc", "notes", "source"):
                if not isinstance(slide.get(key), str) or not slide[key].strip():
                    raise BuildError(f"{sw}.{key} must be a non-empty string")
            kind = slide.get("kind", "")
            if kind not in PRACTICAL_KINDS:
                raise BuildError(f"{sw}.kind is unsupported: {kind}")
            demo = slide.get("demo")
            if demo not in PRACTICAL_DEMOS:
                raise BuildError(f"{sw}.demo is unsupported: {demo}")
            if demo:
                demo_count += 1
            cards = slide.get("cards")
            if not isinstance(cards, list):
                raise BuildError(f"{sw}.cards must be a list")
            for card in cards:
                if (not isinstance(card, list) or len(card) != 2
                        or any(not isinstance(part, str) or not part.strip() for part in card)):
                    raise BuildError(f"{sw}.cards entries must be [title, body] string pairs")
            code = slide.get("code")
            if code is not None and (not isinstance(code, str) or not code.strip()):
                raise BuildError(f"{sw}.code must be null or non-empty text")
            quiz = slide.get("quiz")
            if quiz is not None:
                if not isinstance(quiz, dict) or not isinstance(quiz.get("question"), str):
                    raise BuildError(f"{sw}.quiz must include a question")
                options = quiz.get("options")
                correct = quiz.get("correct")
                if not isinstance(options, list) or len(options) < 2 or any(not isinstance(o, str) or not o.strip() for o in options):
                    raise BuildError(f"{sw}.quiz.options must contain at least two choices")
                if isinstance(correct, bool) or not isinstance(correct, int) or not 0 <= correct < len(options):
                    raise BuildError(f"{sw}.quiz.correct is outside options")
                if not isinstance(quiz.get("explain"), str) or not quiz["explain"].strip():
                    raise BuildError(f"{sw}.quiz.explain must be non-empty")
                quiz_count += 1
            photos = slide.get("photos") or []
            if kind == "photo" and not photos:
                raise BuildError(f"{sw} is a photo slide without photos")
            if photos:
                steps = slide.get("photoSteps")
                if not isinstance(steps, list) or not steps or any(not isinstance(s, str) or not s.strip() for s in steps):
                    raise BuildError(f"{sw}.photoSteps must be a non-empty string list")
            for photo in photos:
                if not isinstance(photo, dict) or not isinstance(photo.get("label"), str) or not photo["label"].strip():
                    raise BuildError(f"{sw} has a photo without a label")
                src = photo.get("src")
                if not isinstance(src, str) or not src.startswith("src/practical/assets/") or not src.endswith(".webp"):
                    raise BuildError(f"{sw} photo src must be a local practical WebP")
                capture = (ROOT / src).resolve()
                if assets_root not in capture.parents:
                    raise BuildError(f"{sw} photo path escapes the practical assets folder")
                try:
                    payload = capture.read_bytes()
                except OSError as exc:
                    raise BuildError(f"missing practical capture: {src}") from exc
                if len(payload) < 16 or payload[:4] != b"RIFF" or payload[8:12] != b"WEBP":
                    raise BuildError(f"invalid WebP practical capture: {src}")
                if any(isinstance(photo.get(k), bool) or not isinstance(photo.get(k), int) or photo[k] <= 0 for k in ("width", "height")):
                    raise BuildError(f"{sw} photo dimensions must be positive integers")
                capture_paths.append(capture)
                photo_count += 1

        script_relative = f"src/practical/{deck_id}.deck.js"
        script_path = SRC / "practical" / f"{deck_id}.deck.js"
        script = ("/* Generated by scripts/build_site.py from "
                  f"src/practical/{deck_id}.json; edit the JSON instead. */\n"
                  f"window.__registerPracticalDeck({script_json(deck)});\n")
        scripts.append((script_path, script))
        metadata = {key: value for key, value in deck.items() if key != "slides"}
        metadata.update({
            "script": script_relative,
            "slideCount": len(slides),
            "photoCount": photo_count,
            "quizCount": quiz_count,
            "demoCount": demo_count,
        })
        manifest.append(metadata)
    return manifest, scripts, capture_paths


def build_figures() -> dict[str, str]:
    figures = {}
    for key in FIGURE_KEYS:
        png = SRC / "figures" / f"fig{key}_s.png"
        webp = SRC / "figures" / f"fig{key}_s.webp"
        try:
            payload = png.read_bytes()
        except OSError as exc:
            raise BuildError(f"required question figure missing or unreadable: {png.relative_to(ROOT)} ({exc})") from exc
        if not payload.startswith(b"\x89PNG\r\n\x1a\n"):
            raise BuildError(f"expected a PNG image: {png.relative_to(ROOT)}")
        mime = "image/png"
        # A committed WebP sibling (converted offline at the same pixels) is
        # embedded instead when smaller: figures ship inside the single-file
        # shell, so their bytes are first-load bytes on every device.
        try:
            webp_payload = webp.read_bytes()
        except OSError:
            webp_payload = None
        if webp_payload and len(webp_payload) < len(payload) \
                and webp_payload[:4] == b"RIFF" and webp_payload[8:12] == b"WEBP":
            payload, mime = webp_payload, "image/webp"
        figures[key] = f"data:{mime};base64," + base64.b64encode(payload).decode("ascii")
    return figures


def asset_data_uri(relative: str, mime: str, signature: bytes | None = None) -> str:
    path = SRC / relative
    try:
        payload = path.read_bytes()
    except OSError as exc:
        raise BuildError(f"required design asset missing or unreadable: {path.relative_to(ROOT)} ({exc})") from exc
    if signature and not payload.startswith(signature):
        raise BuildError(f"invalid {mime} asset: {path.relative_to(ROOT)}")
    return f"data:{mime};base64," + base64.b64encode(payload).decode("ascii")


def script_json(value: Any) -> str:
    """Serialize JSON safely inside an HTML script element."""
    return (json.dumps(value, ensure_ascii=False, separators=(",", ":"))
            .replace("&", "\\u0026").replace("<", "\\u003c").replace(">", "\\u003e")
            .replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))


def bundle_sources(paths: tuple[str, ...], *, kind: str) -> str:
    output = []
    for relative in paths:
        source_path = SRC / relative
        source = read_text(source_path).strip()
        if not source:
            raise BuildError(f"{kind} source cannot be empty: {source_path.relative_to(ROOT)}")
        if kind == "JavaScript" and re.search(r"^\s*(?:import\s|export\s)", source, re.MULTILINE):
            raise BuildError(
                f"ES module syntax found in {source_path.relative_to(ROOT)}. "
                "The site is bundled into a classic inline script; keep these ordered source fragments import/export-free."
            )
        output.append(f"\n/* ===== {kind} source: {relative} ===== */\n{source}\n")
    return "\n".join(output)


def replace_once(template: str, marker: str, value: str) -> str:
    occurrences = template.count(marker)
    if occurrences != 1:
        raise BuildError(f"template must contain exactly one {marker} placeholder (found {occurrences})")
    return template.replace(marker, value, 1)


def atomic_write(path: Path, content: str) -> None:
    temporary = path.with_name(path.name + ".tmp")
    try:
        temporary.write_text(content, encoding="utf-8")
        temporary.replace(path)
    except OSError as exc:
        temporary.unlink(missing_ok=True)
        raise BuildError(f"could not write {path.relative_to(ROOT)}: {exc}") from exc


def compute_build_id(html: str, sw_template: str,
                     practical_scripts: list[tuple[Path, str]],
                     practical_captures: list[Path],
                     pwa_assets: Sequence[Path] = ()) -> str:
    """Version every cached byte, including payloads absent from the shell."""
    fingerprint = hashlib.sha256(html.encode("utf-8"))
    fingerprint.update(sw_template.encode("utf-8"))
    for _, deck_script in practical_scripts:
        fingerprint.update(deck_script.encode("utf-8"))
    for asset in [*practical_captures, *pwa_assets]:
        fingerprint.update(asset.read_bytes())
    return fingerprint.hexdigest()[:12]


def main() -> int:
    data = read_json(SRC / "data.json")
    question_count = validate_data(data)
    practical_manifest, practical_scripts, practical_captures = load_practical_decks({c["id"] for c in data})
    manifest = read_json(PWA / "manifest.json")
    if not isinstance(manifest, dict) or not isinstance(manifest.get("icons"), list):
        raise BuildError("src/pwa/manifest.json must be an object with an icons list")
    for icon in manifest["icons"]:
        if not isinstance(icon, dict) or not isinstance(icon.get("src"), str):
            raise BuildError("each PWA manifest icon must include a src path")
        icon_path = SRC.parent / icon["src"]
        if not icon_path.is_file():
            raise BuildError(f"manifest icon does not exist: {icon['src']}")

    template = read_text(SRC / "app_template.html")
    css = bundle_sources(STYLE_SOURCES, kind="CSS")
    css = replace_once(css, "__CAIRO_ARABIC_FONT__", asset_data_uri(FONT_SOURCES[0], "font/woff2", b"wOF2"))
    css = replace_once(css, "__CAIRO_LATIN_FONT__", asset_data_uri(FONT_SOURCES[1], "font/woff2", b"wOF2"))
    js = bundle_sources(SCRIPT_SOURCES, kind="JavaScript")
    figures = build_figures()
    js = replace_once(js, "__DATA__", script_json(data))
    js = replace_once(js, "__FIGS__", script_json(figures))
    js = replace_once(js, "__PRACTICAL_MANIFEST__", script_json(practical_manifest))
    html = replace_once(template, "__CSS_BUNDLE__", css)
    html = replace_once(html, "__JS_BUNDLE__", js)
    if any(marker in html for marker in ("__CSS_BUNDLE__", "__JS_BUNDLE__", "__DATA__", "__FIGS__", "__PRACTICAL_MANIFEST__")):
        raise BuildError("unexpanded build placeholder remains in generated HTML")

    sw_template = read_text(PWA / "sw.js")
    if sw_template.count("__BUILD_ID__") != 1:
        raise BuildError("src/pwa/sw.js must contain exactly one __BUILD_ID__ placeholder")
    # Roll the runtime cache when the worker itself, a lazy deck, or a capture
    # changes too, even if the lightweight shell HTML stayed byte-identical.
    pwa_assets = [PWA / "manifest.json", PWA / "favicon-32-v2.png", PWA / "apple-touch-icon-v2.png"]
    pwa_assets.extend(SRC.parent / icon["src"] for icon in manifest["icons"])
    pwa_assets.extend(SRC / "mascot" / f"encouragement-{index}.webp" for index in range(1, 5))
    pwa_assets.append(SRC / "mascot" / "home-guide.webp")
    build_id = compute_build_id(html, sw_template, practical_scripts, practical_captures, pwa_assets)
    sw = sw_template.replace("__BUILD_ID__", build_id, 1)
    manifest_text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"

    # Validate and assemble everything before replacing any generated artifact.
    atomic_write(ROOT / "index.html", html)
    for script_path, deck_script in practical_scripts:
        atomic_write(script_path, deck_script)
    atomic_write(ROOT / "manifest.json", manifest_text)
    atomic_write(ROOT / "sw.js", sw)
    practical_slides = sum(deck["slideCount"] for deck in practical_manifest)
    print(f"wrote {ROOT / 'index.html'} ({len(html.encode('utf-8')) / 1024:.0f} KB) — {len(data)} courses, {question_count} questions")
    print(f"prepared {len(practical_scripts)} lazy practical decks ({practical_slides} slides, {len(practical_captures)} captures)")
    print(f"copied manifest.json + sw.js (build id {build_id})")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except BuildError as exc:
        print(f"build failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
