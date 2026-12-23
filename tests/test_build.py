"""Fast, dependency-free contracts for the static build and source layout."""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_site  # noqa: E402


class DataSchemaTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((ROOT / "src/data.json").read_text(encoding="utf-8"))

    def test_all_imported_course_batches_are_valid_and_preserved(self):
        self.assertEqual(build_site.validate_data(self.data), 1493)
        self.assertEqual(len(self.data), 8)
        courses = {course["id"]: course for course in self.data}
        counts = {
            cid: sum(len(section["questions"]) for section in course["sections"])
            for cid, course in courses.items()
        }
        self.assertEqual(counts, {
            "ethics": 108, "invest": 271, "acct": 139, "prog": 219,
            "macro": 156, "gov": 120, "ins": 292, "db": 188,
        })
        self.assertEqual(sum(len(course["sections"]) for course in courses.values()), 117)
        self.assertEqual(len(courses["macro"]["sections"]), 19)
        self.assertEqual(sum(len(s["questions"]) for s in courses["macro"]["sections"] if s["type"] == "mcq"), 87)
        self.assertEqual(sum(len(s["questions"]) for s in courses["macro"]["sections"] if s["type"] == "tf"), 69)
        macro_q24 = next(q for s in courses["macro"]["sections"] if s["type"] == "tf" for q in s["questions"] if q["id"].endswith("-024"))
        self.assertTrue(macro_q24["ans"], "macro T/F 24 follows the checked answer key on PDF page 23")
        self.assertIn("صفحة 19", macro_q24["note"])
        db = courses["db"]["sections"]
        prog = courses["prog"]["sections"]
        self.assertEqual(sum(len(s["questions"]) for s in db if s["type"] == "mcq"), 127)
        self.assertEqual(sum(len(s["questions"]) for s in db if s["type"] == "tf"), 61)
        self.assertEqual(sum(len(s["questions"]) for s in prog if s["type"] == "mcq"), 157)
        self.assertEqual(sum(len(s["questions"]) for s in prog if s["type"] == "tf"), 62)
        self.assertTrue(all(course["sections"] for course in courses.values()), "all imported courses should have question sections")
        db_figures = [q for section in db for q in section["questions"] if q.get("fig")]
        self.assertEqual(len(db_figures), 11)
        self.assertTrue(all(q["fig"] == "db1" for q in db_figures))
        prog_figures = [q for section in prog for q in section["questions"] if q.get("fig")]
        self.assertEqual(len(prog_figures), 27)
        self.assertEqual({q["fig"] for q in prog_figures}, {"1", "2", "3"})
        palette = {"#E52729", "#E97371", "#1A1716", "#ECEBEB", "#A29594", "#C4BCBA", "#DEDDDD"}
        self.assertTrue(all(course["color"] in palette for course in self.data))

    def test_duplicate_course_ids_are_rejected(self):
        invalid = [dict(self.data[0]), dict(self.data[0])]
        with self.assertRaisesRegex(build_site.BuildError, "duplicate course id"):
            build_site.validate_data(invalid)

    def test_invalid_mcq_answer_is_rejected(self):
        invalid = [{"id": "x", "title": "Course", "sections": [{
            "id": "s", "title": "Section", "type": "mcq", "questions": [{
                "id": "q", "q": "Stem?", "options": ["A", "B"], "ans": 2,
            }],
        }]}]
        with self.assertRaisesRegex(build_site.BuildError, "within options"):
            build_site.validate_data(invalid)

    def test_duplicate_section_ids_are_rejected_within_course(self):
        section = {"id": "same", "title": "Section", "type": "mcq", "questions": [
            {"id": "q1", "q": "Stem?", "options": ["A", "B"], "ans": 0},
        ]}
        invalid = [{"id": "x", "title": "Course", "sections": [section, dict(section)]}]
        with self.assertRaisesRegex(build_site.BuildError, "duplicate section id"):
            build_site.validate_data(invalid)

    def _valid_course(self, **question_overrides):
        question = {"id": "q", "q": "Stem?", "options": ["A", "B"], "ans": 0, "note": "n"}
        question.update(question_overrides)
        return [{"id": "x", "title": "Course", "color": "#AABBCC", "sections": [{
            "id": "s", "title": "Section", "type": "mcq", "questions": [question],
        }]}]

    def test_duplicate_mcq_options_are_rejected(self):
        with self.assertRaisesRegex(build_site.BuildError, "must not contain duplicates"):
            build_site.validate_data(self._valid_course(options=["A", "A"], ans=0))

    def test_unknown_figure_key_is_rejected(self):
        with self.assertRaisesRegex(build_site.BuildError, r"\.fig must be one of"):
            build_site.validate_data(self._valid_course(fig="nope"))

    def test_non_string_note_is_rejected(self):
        with self.assertRaisesRegex(build_site.BuildError, r"\.note must be a string"):
            build_site.validate_data(self._valid_course(note=12345))

    def test_invalid_course_color_is_rejected(self):
        invalid = self._valid_course()
        invalid[0]["color"] = "red;}</style><script>alert(1)</script>"
        with self.assertRaisesRegex(build_site.BuildError, r"\.color must be a #RRGGBB"):
            build_site.validate_data(invalid)

    def test_duplicate_question_ids_are_rejected_across_sections(self):
        q = {"id": "same", "q": "Stem?", "options": ["A", "B"], "ans": 0}
        invalid = [{"id": "x", "title": "Course", "sections": [
            {"id": "s1", "title": "One", "type": "mcq", "questions": [q]},
            {"id": "s2", "title": "Two", "type": "mcq", "questions": [q]},
        ]}]
        with self.assertRaisesRegex(build_site.BuildError, "duplicate question id"):
            build_site.validate_data(invalid)


class SourceLayoutTests(unittest.TestCase):
    def test_source_pdfs_are_not_tracked_in_git(self):
        # F11: the source PDFs stay local-only (copyright, per .gitignore);
        # they must not be committed even though older revisions tracked them.
        import subprocess
        tracked = subprocess.run(
            ["git", "ls-files", "sources"], cwd=ROOT,
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(tracked.returncode, 0, tracked.stderr)
        self.assertNotIn(".pdf", tracked.stdout.lower())

    def test_macroeconomics_import_markdown_is_preserved(self):
        markdown = ROOT / "sources/macro-economics-organized.md"
        self.assertTrue(markdown.is_file())
        text = markdown.read_text(encoding="utf-8")
        self.assertIn("87 سؤالًا", text)
        self.assertIn("69 سؤالًا", text)
        self.assertIn("صفحة 23", text)

    def test_declared_build_sources_exist_and_are_nonempty(self):
        for relative in build_site.STYLE_SOURCES + build_site.SCRIPT_SOURCES:
            path = ROOT / "src" / relative
            self.assertTrue(path.is_file(), relative)
            self.assertTrue(path.read_text(encoding="utf-8").strip(), relative)
        for relative in build_site.FONT_SOURCES:
            self.assertTrue((ROOT / "src" / relative).is_file(), relative)

    def test_home_guide_webp_is_reproducible_from_its_png_source(self):
        source = ROOT / "src/mascot/home-guide.png"
        output = ROOT / "src/mascot/home-guide.webp"
        self.assertTrue(source.read_bytes().startswith(b"\x89PNG\r\n\x1a\n"))
        webp = output.read_bytes()
        self.assertGreaterEqual(len(webp), 16)
        self.assertEqual(webp[:4], b"RIFF")
        self.assertEqual(webp[8:12], b"WEBP")
        generator = (ROOT / "scripts/make_icons.py").read_text(encoding="utf-8")
        self.assertIn('HOME_GUIDE_SOURCE = PWA.parent / "mascot" / "home-guide.png"', generator)
        self.assertIn('output = HOME_GUIDE_SOURCE.with_suffix(".webp")', generator)

    def test_pages_deployment_checks_current_pwa_assets_and_artifact_name(self):
        workflow = (ROOT / ".github/workflows/pages.yml").read_text(encoding="utf-8")
        self.assertIn("src/pwa/icon-192-v2.png", workflow)
        self.assertIn("src/pwa/icon-512-v2.png", workflow)
        self.assertIn("actions/upload-pages-artifact@v5", workflow)
        self.assertIn("actions/deploy-pages@v5", workflow)
        self.assertIn("artifact_name: github-pages", workflow)
        # F3/F8: Pages must rebuild from source and ship an allowlist only —
        # never the stale committed bundle or the whole src/ tree.
        self.assertIn("python3 scripts/build_site.py", workflow)
        self.assertIn("src/practical/assets", workflow)
        self.assertNotIn("cp -R src _site/src", workflow)

    def test_pages_allowlist_covers_service_worker_precache(self):
        # The Pages artifact is an allowlist (F8); if sw.js precaches a file
        # the allowlist does not ship, offline install silently degrades.
        import re as _re
        sw = (ROOT / "src/pwa/sw.js").read_text(encoding="utf-8")
        pages = (ROOT / ".github/workflows/pages.yml").read_text(encoding="utf-8")
        entries = []
        for name in ("REQUIRED", "OPTIONAL"):
            block = _re.search(r"const " + name + r" = \[(.*?)\];", sw, _re.S).group(1)
            entries += _re.findall(r"'([^']*)'", block)
        for entry in entries:
            path = entry.lstrip("./").split("?")[0]
            if not path:
                continue  # './' is index.html itself
            self.assertTrue((ROOT / path).is_file(), f"precached file missing on disk: {path}")
            if path.startswith("src/mascot/"):
                self.assertIn("src/mascot/*.webp", pages, path)
            elif path.startswith("src/practical/assets/"):
                self.assertIn("src/practical/assets/*.webp", pages, path)
            elif path.startswith("src/pwa/"):
                self.assertIn(path.split("/")[-1], pages, path)
            else:
                self.assertIn(path, pages, path)

    def test_local_fonts_are_embeddable_assets(self):
        self.assertTrue(build_site.asset_data_uri(build_site.FONT_SOURCES[0], "font/woff2", b"wOF2").startswith("data:font/woff2;base64,"))

    def test_brand_background_matches_light_dark_grid_and_motion_design(self):
        base = (ROOT / "src/styles/base.css").read_text(encoding="utf-8")
        tokens = (ROOT / "src/styles/tokens.css").read_text(encoding="utf-8")
        responsive = (ROOT / "src/styles/responsive.css").read_text(encoding="utf-8")
        self.assertIn("--grid-size:28px", tokens)
        self.assertIn("--grid-line:rgba(26,23,22,.13)", tokens)
        self.assertIn("--grid-line:rgba(236,235,235,.13)", tokens)
        self.assertIn("body::before,body::after", base)
        self.assertIn("radial-gradient(ellipse at center,#000 35%,transparent 80%)", base)
        self.assertIn("animation:brand-grid-scroll 3.2s linear infinite", base)
        self.assertIn("background-image:var(--paper-noise)", base)
        self.assertIn("body::before{animation:none !important}", responsive)
        self.assertIn("@media (prefers-reduced-motion: reduce)", responsive)

    def test_bundle_stays_a_classic_script_with_explicit_order(self):
        source = build_site.bundle_sources(build_site.SCRIPT_SOURCES, kind="JavaScript")
        self.assertIn("const DATA = __DATA__;", source)
        self.assertIn("const PRACTICAL_DECKS = __PRACTICAL_MANIFEST__;", source)
        self.assertIn("function renderHome()", source)
        self.assertIn("function renderPractical()", source)
        self.assertLess(source.index("Source module: 00-core"), source.index("Source module: 10-progress"))
        self.assertLess(source.index("Source module: 10-progress"), source.index("Source module: 80-keyboard-pwa"))
        self.assertNotRegex(source, r"(?m)^\s*(?:import\s|export\s)")

    def test_json_embedded_in_script_cannot_close_the_script_element(self):
        payload = {"q": "</script><img src=x>", "line": "\u2028"}
        encoded = build_site.script_json(payload)
        self.assertNotIn("</script", encoded.lower())
        self.assertEqual(json.loads(encoded), payload)

    def test_practical_decks_are_valid_lazy_payloads_with_local_captures(self):
        data = json.loads((ROOT / "src/data.json").read_text(encoding="utf-8"))
        manifest, scripts, captures = build_site.load_practical_decks({course["id"] for course in data})
        self.assertEqual([(deck["id"], deck["slideCount"], deck["photoCount"]) for deck in manifest], [
            ("db", 33, 28), ("prog", 32, 14),
        ])
        self.assertTrue(all("slides" not in deck for deck in manifest))
        self.assertEqual(sum(deck["quizCount"] for deck in manifest), 7)
        self.assertEqual(len(captures), 42)
        self.assertEqual(len(set(captures)), 42)
        self.assertLess(sum(path.stat().st_size for path in captures), 2 * 1024 * 1024)
        for path, generated in scripts:
            self.assertTrue(path.is_file(), path.name)
            self.assertEqual(path.read_text(encoding="utf-8"), generated)
            self.assertTrue(generated.startswith("/* Generated by scripts/build_site.py"))
        self.assertLess((ROOT / "index.html").stat().st_size, 1200 * 1024)

    def test_cache_version_covers_shell_worker_and_every_lazy_payload(self):
        with tempfile.TemporaryDirectory() as folder:
            capture = Path(folder) / "capture.webp"
            capture.write_bytes(b"capture-v1")
            scripts = [(Path("db.deck.js"), "deck-v1")]
            icon = Path(folder) / "icon.png"
            icon.write_bytes(b"icon-v1")
            original = build_site.compute_build_id("shell-v1", "worker-v1", scripts, [capture], [icon])
            changed = {
                build_site.compute_build_id("shell-v2", "worker-v1", scripts, [capture], [icon]),
                build_site.compute_build_id("shell-v1", "worker-v2", scripts, [capture], [icon]),
                build_site.compute_build_id("shell-v1", "worker-v1", [(Path("db.deck.js"), "deck-v2")], [capture], [icon]),
            }
            capture.write_bytes(b"capture-v2")
            changed.add(build_site.compute_build_id("shell-v1", "worker-v1", scripts, [capture], [icon]))
            icon.write_bytes(b"icon-v2")
            changed.add(build_site.compute_build_id("shell-v1", "worker-v1", scripts, [capture], [icon]))
            self.assertRegex(original, r"^[0-9a-f]{12}$")
            self.assertNotIn(original, changed)
            self.assertEqual(len(changed), 5)

    def test_template_has_one_slot_for_each_inline_bundle(self):
        template = (ROOT / "src/app_template.html").read_text(encoding="utf-8")
        self.assertEqual(template.count("__CSS_BUNDLE__"), 1)
        self.assertEqual(template.count("__JS_BUNDLE__"), 1)
        self.assertEqual(template.count("<style>"), 1)
        # Two script tags by design: the <head> theme-init (F7) precedes the
        # single bundle slot at the end of <body>.
        self.assertEqual(template.count("<script>"), 2)
        self.assertLess(template.index("qb.theme"), template.index("__CSS_BUNDLE__"))


if __name__ == "__main__":
    unittest.main()
