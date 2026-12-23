# -*- coding: utf-8 -*-
"""Project paths shared by the live audit tool (all relative to the repo).

Only audit.py + this module are live; the one-off extraction pipeline that
used to consume these paths is frozen in scripts/archive/extract/ (see
scripts/archive/README.md). PDFS now points at the real sources/ folder
(local-only PDFs, gitignored) instead of the long-gone pdfs/ directory.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))          # scripts/extract
ROOT = os.path.dirname(os.path.dirname(HERE))              # repo root
PDFS = os.path.join(ROOT, 'sources')                       # source PDFs (local-only, not committed)
SRC = os.path.join(ROOT, 'src')                            # app_template.html + data.json + figures
DATA = os.path.join(SRC, 'data.json')

for p in (ROOT, HERE):
    if p not in sys.path:
        sys.path.insert(0, p)
