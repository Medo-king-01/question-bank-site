#!/usr/bin/env python3
"""Import an organized/solved markdown question bank into src/data.json.

Expected markdown layout (the "منسّم ومحلول" export format):

    ## القسم الأول: أسئلة الاختيار من متعدد (N سؤالًا)
    **1.** stem
    - **أ)** option
    ...
    **الإجابة الصحيحة: (ج) option text**
    <sub>المصدر: س1 — صفحة 1</sub>

    ## القسم الثاني: أسئلة الصح والخطأ (N سؤالًا)
    **1.** statement
    **الإجابة: (صواب ✓)**   # or (خطأ ✗)
    <sub>المصدر: س1 — صفحة 5</sub>

An optional "فهرس سريع" table maps thematic axes to question ranges:

    | المحور | أسئلة الاختيار من متعدد | أسئلة الصح والخطأ |
    |---|---|---|
    | title | 1–10 | 1–10 |

Each axis becomes one mcq section and one tf section, in original order.
Without the table the whole bank becomes a single mcq + tf section pair.

Usage:
    python3 scripts/import_bank_md.py <file.md> <course_id> [--write]

Dry-run by default: validates structure, cross-checks every MCQ answer
letter against its option text, runs the audit's text-hygiene rules, and
prints a summary. Pass --write to replace the course's sections in
src/data.json (every other course stays byte-identical).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "src" / "data.json"

MAX_STEM_LEN = 600   # advisory limits, mirrors scripts/extract/audit.py
MAX_OPT_LEN = 300
MAX_NOTE_LEN = 1200

TAG_RE = re.compile(r"<\s*/?\s*([a-zA-Z][a-zA-Z0-9]*)\b[^<>]*>")
HTML_ENTITY_RE = re.compile(r"&(#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);")
DANGEROUS_TAG_RE = re.compile(
    r"<\s*(script|iframe|object|embed|style|link|meta|form|input|svg)\b", re.I
)
BIDI_CHARS = "\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\u200e\u200f"
AL_SPLIT_RE = re.compile(r"(?<![\u0621-\u064a])ال (?=[\u0621-\u064a])")

LETTER_INDEX = {"أ": 0, "ا": 0, "ب": 1, "ج": 2, "د": 3, "هـ": 4, "ه": 4, "و": 5}

Q_START_RE = re.compile(r"^\*\*(\d+)\.\*\*\s*(.*)$")
OPTION_RE = re.compile(r"^- \*\*([أ-يهـ]+)\)\*\*\s*(.*?)\s*$")
MCQ_ANS_RE = re.compile(r"^\*\*الإجابة الصحيحة:\s*(?:\(([أ-يهـ]+)\)\s*)?(.*?)\*\*\s*$")
TF_ANS_RE = re.compile(r"^\*\*الإجابة:\s*\((صح|صواب|خطأ)[^)]*\)\*\*\s*$")
SOURCE_RE = re.compile(r"^<sub>(.*?)</sub>\s*$")
RANGE_RE = re.compile(r"(\d+)\s*(?:[–—-]+)\s*(\d+)|(\d+)")


class ImportError_(Exception):
    pass


def norm(text: str) -> str:
    """Light normalization for answer↔option cross-checking."""
    text = unicodedata.normalize("NFC", text)
    text = text.replace("\u0640", "")  # tatweel
    text = re.sub(r"\s+", " ", text).strip()
    text = text.replace("،", ",").replace("؛", ";").replace(":", ":")
    return text


POINT_MARK_RE = re.compile(r"\s*\[\s*\d+\s*\]\s*$")


def strip_point_mark(text: str) -> str:
    """Remove the trailing [1]-style score allocation copied from source PDFs."""
    return POINT_MARK_RE.sub("", text).rstrip()


DETACHED_FINAL_LETTER_RE = re.compile(r"([ء-ي][ًٌٍَُِّْ]*)\s+([اة][ًٌٍَُِّْ]*)$")


def join_detached_final_alif(text: str) -> str:
    """Repair PDF extraction that separates final alef/taa marbuta from its word."""
    return DETACHED_FINAL_LETTER_RE.sub(r"\1\2", text)


def check_text(label: str, where: str, txt: str, problems: list[str]) -> None:
    """Mirror of audit.py's untrusted-content checks (structural subset)."""
    if not txt:
        return
    m = TAG_RE.search(txt)
    if m:
        problems.append(f"{where}: {label} has markup tag <{m.group(1)}>")
    if DANGEROUS_TAG_RE.search(txt):
        problems.append(f"{where}: {label} has a dangerous tag opening")
    m = HTML_ENTITY_RE.search(txt)
    if m:
        problems.append(f"{where}: {label} has HTML entity &{m.group(1)};")
    bad = [ch for ch in txt if ord(ch) < 32 and ch not in "\n\r\t"]
    if bad:
        problems.append(f"{where}: {label} has control chars {[hex(ord(c)) for c in bad[:3]]}")
    if any(ch in BIDI_CHARS for ch in txt):
        problems.append(f"{where}: {label} has bidi control chars")
    if txt.count("(") != txt.count(")"):
        problems.append(f"{where}: {label} has unbalanced parentheses: {txt[:70]!r}")
    if AL_SPLIT_RE.search(txt):
        problems.append(f"{where}: {label} has split 'ال': {txt[:70]!r}")


def slice_sections(md: str) -> tuple[str, str]:
    """Return (mcq_part, tf_part) using the two standard ## headings."""
    headings = [(m.start(), m.group(0)) for m in re.finditer(r"^## .+$", md, re.M)]
    mcq_start = tf_start = notes_start = None
    for i, (pos, h) in enumerate(headings):
        if "اختيار من متعدد" in h and mcq_start is None:
            mcq_start = pos
        elif "صح" in h and "خطأ" in h and tf_start is None:
            tf_start = pos
        elif mcq_start is not None and tf_start is not None and notes_start is None and i > 0:
            notes_start = pos
            break
    if mcq_start is None or tf_start is None:
        raise ImportError_("could not find the MCQ / true-false ## headings in the file")
    if tf_start < mcq_start:
        raise ImportError_("true-false section appears before the MCQ section")
    mcq_part = md[mcq_start:tf_start]
    tf_part = md[tf_start: notes_start if notes_start else len(md)]
    return mcq_part, tf_part


def parse_axes(md: str) -> list[tuple[str, tuple[int, int] | None, tuple[int, int] | None]]:
    """Parse the فهرس سريع table into (title, mcq_range, tf_range) rows."""
    m = re.search(r"فهرس سريع[^\n]*\n(?:[ \t]*\n)?((?:\|.*\n)+)", md)
    if not m:
        return []
    axes = []
    for row in m.group(1).splitlines():
        cells = [c.strip() for c in row.strip().strip("|").split("|")]
        if len(cells) != 3:
            continue
        if set(cells[0]) <= set("-: "):  # separator row
            continue
        if "المحور" in cells[0]:
            continue

        def parse_range(cell: str):
            rm = RANGE_RE.search(cell.replace("،", ","))
            if not rm:
                return None
            if rm.group(1):
                return (int(rm.group(1)), int(rm.group(2)))
            return (int(rm.group(3)), int(rm.group(3)))

        mcq_r, tf_r = parse_range(cells[1]), parse_range(cells[2])
        if mcq_r and tf_r:
            axes.append((cells[0], mcq_r, tf_r))
    return axes


def parse_mcq(part: str) -> list[dict]:
    lines = part.split("\n")
    questions: list[dict] = []
    current_group = None
    i = 0
    while i < len(lines):
        heading = re.match(r"^###\s+(.+)$", lines[i].strip())
        if heading:
            current_group = heading.group(1).strip()
        m = Q_START_RE.match(lines[i])
        if not m:
            i += 1
            continue
        num = int(m.group(1))
        question_group = current_group
        stem_parts = [m.group(2)] if m.group(2) else []
        i += 1
        # stem continuation until the first blank line, then skip blanks
        while i < len(lines) and lines[i].strip() and not OPTION_RE.match(lines[i]) \
                and not Q_START_RE.match(lines[i]):
            stem_parts.append(lines[i].strip())
            i += 1
        while i < len(lines) and not lines[i].strip():
            i += 1
        options = []
        while i < len(lines):
            om = OPTION_RE.match(lines[i])
            if not om:
                break
            options.append((om.group(1), om.group(2)))
            i += 1
        ans_letter = ans_text = None
        source = None
        annotations = []
        while i < len(lines) and not Q_START_RE.match(lines[i]):
            line = lines[i].strip()
            heading = re.match(r"^###\s+(.+)$", line)
            if heading:
                current_group = heading.group(1).strip()
            am = MCQ_ANS_RE.match(line)
            if am:
                ans_letter = am.group(1)
                ans_text = join_detached_final_alif(strip_point_mark(am.group(2).strip()))
            sm = SOURCE_RE.match(line)
            if sm:
                source = sm.group(1).strip()
            if line.startswith(">"):
                annotation = re.sub(r"\*\*|`", "", line.lstrip("> ")).strip()
                if annotation:
                    annotations.append(annotation)
            if line.startswith("## "):
                break
            i += 1
        stem = strip_point_mark(" ".join(p for p in (s.strip() for s in stem_parts) if p))
        option_texts = [join_detached_final_alif(strip_point_mark(t)) for _, t in options]
        # Some source questions print their choices inline in parentheses rather
        # than as A/B/C/D bullets. Promote only a clear 2–6 item dash-separated
        # list; leave any other parentheses as part of the question.
        if not option_texts:
            inline = re.search(r"\(([^()]*(?:[–—-])[^()]*)\)", stem)
            if inline:
                candidates = [part.strip() for part in re.split(r"\s*[–—-]\s*", inline.group(1))]
                if 2 <= len(candidates) <= 6 and all(candidates):
                    option_texts = [join_detached_final_alif(strip_point_mark(item)) for item in candidates]
                    stem = strip_point_mark((stem[:inline.start()] + stem[inline.end():]).strip())
        questions.append(
            {
                "num": num,
                "group": question_group,
                "q": stem,
                "options": option_texts,
                "letters": [l for l, _ in options],
                "ans_letter": ans_letter,
                "ans_text": ans_text,
                "note_source": source,
                "note_extra": " ".join(annotations) or None,
            }
        )
    return questions


def parse_tf(part: str) -> list[dict]:
    lines = part.split("\n")
    questions: list[dict] = []
    current_group = None
    i = 0
    while i < len(lines):
        heading = re.match(r"^###\s+(.+)$", lines[i].strip())
        if heading:
            current_group = heading.group(1).strip()
        m = Q_START_RE.match(lines[i])
        if not m:
            i += 1
            continue
        num = int(m.group(1))
        question_group = current_group
        stem_parts = [m.group(2)] if m.group(2) else []
        i += 1
        while i < len(lines) and lines[i].strip() and not Q_START_RE.match(lines[i]):
            stem_parts.append(lines[i].strip())
            i += 1
        while i < len(lines) and not lines[i].strip():
            i += 1
        ans = None
        source = None
        annotations = []
        while i < len(lines) and not Q_START_RE.match(lines[i]):
            line = lines[i].strip()
            heading = re.match(r"^###\s+(.+)$", line)
            if heading:
                current_group = heading.group(1).strip()
            am = TF_ANS_RE.match(line)
            if am:
                ans = am.group(1) in ("صح", "صواب")
            sm = SOURCE_RE.match(line)
            if sm:
                source = sm.group(1).strip()
            if line.startswith(">"):
                annotation = re.sub(r"\*\*|`", "", line.lstrip("> ")).strip()
                if annotation:
                    annotations.append(annotation)
            if line.startswith("## "):
                break
            i += 1
        questions.append(
            {
                "num": num,
                "group": question_group,
                "q": strip_point_mark(" ".join(p for p in (s.strip() for s in stem_parts) if p)),
                "ans": ans,
                "note_source": source,
                "note_extra": " ".join(annotations) or None,
            }
        )
    return questions


def build_sections(course_id: str, axes, mcq: list[dict], tf: list[dict]):
    """Turn parsed questions into site sections (mcq axes first, then tf)."""
    problems: list[str] = []

    # Banks may either number questions continuously with an index table, or
    # restart numbering at each explicit "### المجموعة" heading. Preserve the
    # source group boundaries when present; otherwise use the index ranges.
    grouped = any(q.get("group") for q in (*mcq, *tf))
    buckets = []  # (title, mcq_slice, tf_slice)
    if grouped:
        for kind, items in (("mcq", mcq), ("tf", tf)):
            ordered_groups: dict[str, list[dict]] = {}
            for q in items:
                ordered_groups.setdefault(q.get("group") or "البنك كاملًا", []).append(q)
            flat_nums = [q["num"] for q in items]
            globally_numbered = flat_nums == list(range(1, len(items) + 1))
            locally_numbered = all(
                [q["num"] for q in group_items] == list(range(1, len(group_items) + 1))
                for group_items in ordered_groups.values()
            )
            if not globally_numbered and not locally_numbered:
                problems.append(
                    f"{kind}: question numbering is neither continuous across the bank "
                    "nor restarted cleanly within each group"
                )
            for raw_title, group_items in ordered_groups.items():
                title = re.sub(r"^المجموعة\s+[^:：]+[:：]\s*", "", raw_title).strip()
                buckets.append((title or raw_title, group_items if kind == "mcq" else [],
                                group_items if kind == "tf" else []))
    else:
        for kind, items in (("mcq", mcq), ("tf", tf)):
            nums = [q["num"] for q in items]
            if nums != list(range(1, len(nums) + 1)):
                problems.append(f"{kind}: numbers are not a contiguous 1..N sequence: {nums}")

        if not axes:
            axes = [("البنك كاملًا", (1, len(mcq)), (1, len(tf)))]

        def in_range(n: int, r) -> bool:
            return r[0] <= n <= r[1]

        covered_mcq: set[int] = set()
        covered_tf: set[int] = set()
        for title, mr, tr in axes:
            mq = [q for q in mcq if in_range(q["num"], mr)]
            tq = [q for q in tf if in_range(q["num"], tr)]
            covered_mcq |= {q["num"] for q in mq}
            covered_tf |= {q["num"] for q in tq}
            buckets.append((title, mq, tq))
        if covered_mcq != set(range(1, len(mcq) + 1)):
            missing = sorted(set(range(1, len(mcq) + 1)) - covered_mcq)
            problems.append(f"mcq questions not covered by index ranges: {missing}")
        if covered_tf != set(range(1, len(tf) + 1)):
            missing = sorted(set(range(1, len(tf) + 1)) - covered_tf)
            problems.append(f"tf questions not covered by index ranges: {missing}")

    # --- section / question construction ---------------------------------
    # Section order follows the source document and the existing courses:
    # every mcq axis first (original 1..N numbering), then every tf axis.
    sections: list[dict] = []
    running = {"mcq": 0, "tf": 0}
    for stype in ("mcq", "tf"):
        section_index = 0
        for title, mq, tq in buckets:
            items = mq if stype == "mcq" else tq
            if not items:
                continue
            section_index += 1
            sid = f"{course_id}-t{section_index}-{stype}"
            suffix = "اختيار من متعدد" if stype == "mcq" else "صح أو خطأ"
            built = []
            for q in items:
                running[stype] += 1
                qid = f"{course_id}-{sid}-{running[stype]:03d}"
                note = None
                if q.get("note_source"):
                    note = q["note_source"]
                    if not note.startswith("المصدر"):
                        note = f"المصدر: {note}"
                if q.get("note_extra"):
                    note = f"{q['note_extra']} — {note}" if note else q["note_extra"]
                entry: dict = {"id": qid, "q": q["q"]}
                if stype == "mcq":
                    entry["options"] = q["options"]
                    # Match the answer by its explicit letter when supplied,
                    # otherwise locate the answer text in the choices.
                    letter = q.get("ans_letter")
                    answer = norm(q.get("ans_text") or "")
                    if letter:
                        idx = LETTER_INDEX.get(letter)
                        if idx is None or idx >= len(q["options"]):
                            problems.append(
                                f"{qid}: answer letter {letter!r} does not map to an option"
                            )
                            idx = 0
                        else:
                            got = norm(q["options"][idx])
                            if got != answer:
                                problems.append(
                                    f"{qid}: answer text does not match option {letter}: "
                                    f"{answer!r} != {got!r}"
                                )
                    else:
                        matches = [i for i, option in enumerate(q["options"])
                                   if norm(option) == answer]
                        if len(matches) != 1:
                            problems.append(
                                f"{qid}: answer text maps to {len(matches)} options; "
                                f"cannot select uniquely ({answer!r})"
                            )
                            idx = 0
                        else:
                            idx = matches[0]
                    entry["ans"] = idx
                    if not 2 <= len(q["options"]) <= 6:
                        problems.append(
                            f"{qid}: MCQ has {len(q['options'])} options; expected 2–6"
                        )
                else:
                    if q["ans"] is None:
                        problems.append(f"{qid}: missing صواب/خطأ answer")
                        q["ans"] = False
                    entry["ans"] = q["ans"]
                if note:
                    entry["note"] = note
                built.append(entry)
            sections.append(
                {"id": sid, "title": f"{title} — {suffix}", "type": stype, "questions": built}
            )

    # --- hygiene checks on the final payloads ----------------------------
    for s in sections:
        for q in s["questions"]:
            where = f"{s['id']}/{q['id']}"
            check_text("stem", where, q["q"], problems)
            if len(q["q"]) > MAX_STEM_LEN:
                problems.append(f"{where}: stem longer than {MAX_STEM_LEN} ({len(q['q'])})")
            opts = q.get("options") or []
            if len(set(o.strip() for o in opts)) != len(opts):
                problems.append(f"{where}: duplicate options")
            for oi, o in enumerate(opts):
                check_text(f"opt{oi + 1}", where, o, problems)
                if len(o) > MAX_OPT_LEN:
                    problems.append(f"{where}: option longer than {MAX_OPT_LEN} ({len(o)})")
            note = q.get("note") or ""
            if note:
                check_text("note", where, note, problems)
                if len(note) > MAX_NOTE_LEN:
                    problems.append(f"{where}: note longer than {MAX_NOTE_LEN}")
            # stray markdown left behind by the export
            for field in ("q", "note", *(("options",) if opts else ())):
                val = q.get(field)
                texts = val if field == "options" else [val]
                for t in texts:
                    if t and ("**" in t or "`" in t):
                        problems.append(f"{where}: leftover markdown in {field}: {t[:60]!r}")
    return sections, problems


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Import an organized markdown bank into data.json")
    ap.add_argument("md", help="path to the organized .md file")
    ap.add_argument("course_id", help="target course id inside src/data.json")
    ap.add_argument("--write", action="store_true", help="write sections into src/data.json")
    args = ap.parse_args(argv)

    md_path = Path(args.md)
    if not md_path.is_file():
        print(f"error: file not found: {md_path}", file=sys.stderr)
        return 2

    text = md_path.read_text(encoding="utf-8")
    mcq_part, tf_part = slice_sections(text)
    mcq = parse_mcq(mcq_part)
    tf = parse_tf(tf_part)
    axes = parse_axes(text)

    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    course = next((c for c in data if c.get("id") == args.course_id), None)
    if course is None:
        known = ", ".join(c.get("id", "?") for c in data)
        print(f"error: course {args.course_id!r} not found (known: {known})", file=sys.stderr)
        return 2

    sections, problems = build_sections(args.course_id, axes, mcq, tf)

    n_mcq = sum(len(s["questions"]) for s in sections if s["type"] == "mcq")
    n_tf = sum(len(s["questions"]) for s in sections if s["type"] == "tf")
    print(f"course  : {course['id']} — {course['title']}")
    print(f"axes    : {len(set(s['id'].rsplit('-', 2)[1] for s in sections))}")
    print(f"sections: {len(sections)}")
    for s in sections:
        print(f"  {s['id']:<18} {s['type']:<4} {len(s['questions']):>3}  {s['title']}")
    print(f"questions: {n_mcq} mcq + {n_tf} tf = {n_mcq + n_tf}")

    if problems:
        print(f"\nPROBLEMS ({len(problems)}):", file=sys.stderr)
        for p in problems:
            print(f"  ✗ {p}", file=sys.stderr)
        return 1

    if not args.write:
        print("\nOK — dry run clean. Re-run with --write to update src/data.json.")
        return 0

    had_sections = len(course.get("sections") or [])
    course["sections"] = sections
    DATA_PATH.write_text(
        json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    print(f"\nwrote src/data.json — {args.course_id}.sections: {had_sections} → {len(sections)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
