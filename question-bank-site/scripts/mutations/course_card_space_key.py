"""Regress a native course card back to a non-button element.

A real <button type="button"> gives Enter/Space activation and native scroll
cancellation without a bespoke keydown handler. Replacing it with a clickable
div still passes mouse-only tests, so the accessibility contract must fail.

The test suite must fail on this.
"""
from pathlib import Path

path = Path("src/js/40-navigation-catalog.js")
src = path.read_text(encoding="utf-8")

GOOD = '<button type="button" class="course-card" style="--c:${esc(c.color)}" data-course="${esc(c.id)}">'
BAD = '<div role="button" tabindex="0" class="course-card" style="--c:${esc(c.color)}" data-course="${esc(c.id)}">'
CLOSE_GOOD = """    </button>`;
  });

  const courseGroups"""
CLOSE_BAD = """    </div>`;
  });

  const courseGroups"""

if GOOD not in src or CLOSE_GOOD not in src:
    raise SystemExit("native course-card markup changed; update this mutation")

path.write_text(src.replace(GOOD, BAD, 1).replace(CLOSE_GOOD, CLOSE_BAD, 1), encoding="utf-8")
print("course card regressed from a native button to a clickable div")
