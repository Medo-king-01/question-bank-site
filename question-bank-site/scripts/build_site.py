#!/usr/bin/env python3
"""Build the single-file GitHub Pages site from modular source files.

Usage (unchanged):
    python3 scripts/build_site.py

The site is intentionally shipped as one self-contained HTML file. Source CSS
and ordered classic-script fragments are bundled here; no browser loader,
backend, npm build tool, or external asset request is introduced.
"""
from __future__ import annotations

import base64
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any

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
    "styles/shell.css",
    "styles/responsive.css",
)
SCRIPT_SOURCES = (
    "js/00-core.js",
    "js/10-progress.js",
    "js/20-question-services.js",
    "js/30-session-state.js",
    "js/40-navigation-catalog.js",
    "js/50-quiz-engine.js",
    "js/60-analytics-ui.js",
    "js/70-question-results.js",
    "js/80-keyboard-pwa.js",
)
FIGURE_KEYS = ("1", "2", "3", "db1")
FONT_SOURCES = ("fonts/cairo-arabic.woff2", "fonts/cairo-latin.woff2")
GRID_SOURCE = "patterns/vignette-grid.svg"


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
                if stype == "mcq":
                    options = question.get("options")
                    if not isinstance(options, list) or len(options) < 2:
                        raise BuildError(f"{qw}.options must contain at least two choices")
                    if any(not isinstance(option, str) or not option.strip() for option in options):
                        raise BuildError(f"{qw}.options contains an empty or non-string choice")
                    if isinstance(answer, bool) or not isinstance(answer, int) or not 0 <= answer < len(options):
                        raise BuildError(f"{qw}.ans must be an integer index within options")
                elif not isinstance(answer, bool):
                    raise BuildError(f"{qw}.ans must be a boolean for true/false questions")
                question_count += 1
    return question_count


def build_figures() -> dict[str, str]:
    figures = {}
    for key in FIGURE_KEYS:
        path = SRC / "figures" / f"fig{key}_s.png"
        try:
            payload = path.read_bytes()
        except OSError as exc:
            raise BuildError(f"required question figure missing or unreadable: {path.relative_to(ROOT)} ({exc})") from exc
        if not payload.startswith(b"\x89PNG\r\n\x1a\n"):
            raise BuildError(f"expected a PNG image: {path.relative_to(ROOT)}")
        figures[key] = "data:image/png;base64," + base64.b64encode(payload).decode("ascii")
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


def main() -> int:
    data = read_json(SRC / "data.json")
    question_count = validate_data(data)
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
    css = replace_once(css, "__GRID_BACKGROUND__", asset_data_uri(GRID_SOURCE, "image/svg+xml", b"<svg"))
    css = replace_once(css, "__CAIRO_ARABIC_FONT__", asset_data_uri(FONT_SOURCES[0], "font/woff2", b"wOF2"))
    css = replace_once(css, "__CAIRO_LATIN_FONT__", asset_data_uri(FONT_SOURCES[1], "font/woff2", b"wOF2"))
    js = bundle_sources(SCRIPT_SOURCES, kind="JavaScript")
    figures = build_figures()
    js = replace_once(js, "__DATA__", script_json(data))
    js = replace_once(js, "__FIGS__", script_json(figures))
    html = replace_once(template, "__CSS_BUNDLE__", css)
    html = replace_once(html, "__JS_BUNDLE__", js)
    if "__CSS_BUNDLE__" in html or "__JS_BUNDLE__" in html or "__DATA__" in html or "__FIGS__" in html:
        raise BuildError("unexpanded build placeholder remains in generated HTML")

    sw_template = read_text(PWA / "sw.js")
    if sw_template.count("__BUILD_ID__") != 1:
        raise BuildError("src/pwa/sw.js must contain exactly one __BUILD_ID__ placeholder")
    build_id = hashlib.sha256(html.encode("utf-8")).hexdigest()[:12]
    sw = sw_template.replace("__BUILD_ID__", build_id, 1)
    manifest_text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"

    # Validate and assemble everything before replacing any generated artifact.
    atomic_write(ROOT / "index.html", html)
    atomic_write(ROOT / "manifest.json", manifest_text)
    atomic_write(ROOT / "sw.js", sw)
    print(f"wrote {ROOT / 'index.html'} ({len(html) / 1024:.0f} KB) — {len(data)} courses, {question_count} questions")
    print(f"copied manifest.json + sw.js (build id {build_id})")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except BuildError as exc:
        print(f"build failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
