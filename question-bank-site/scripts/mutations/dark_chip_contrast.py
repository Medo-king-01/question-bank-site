"""Regress the dark-mode answer chip to the classic unreadable pair.

The bug this guards against: a pale answer-chip fill paired with an equally
pale label. It can look plausible in a screenshot while the ✓ glyph nearly
disappears; only a contrast check catches the regression.

The test suite must fail on this.
"""
from pathlib import Path

path = Path("src/styles/tokens.css")
src = path.read_text(encoding="utf-8")

GOOD = "  --ok:var(--color-6); --ok-soft:#2c2928; --ok-ink:var(--color-3);"
BAD = "  --ok:var(--color-4); --ok-soft:#2c2928; --ok-ink:var(--color-4);"

if GOOD not in src:
    raise SystemExit("dark-mode --ok declaration not found; update this mutation")

path.write_text(src.replace(GOOD, BAD, 1), encoding="utf-8")
print("dark-mode answer chip regressed to a pale fill with a light label")
