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

    def test_first_database_batch_is_valid_and_preserved(self):
        self.assertEqual(build_site.validate_data(self.data), 407)
        self.assertEqual(len(self.data), 8)
        courses = {course["id"]: course for course in self.data}
        db = courses["db"]["sections"]
        prog = courses["prog"]["sections"]
        self.assertEqual(sum(len(s["questions"]) for s in db if s["type"] == "mcq"), 127)
        self.assertEqual(sum(len(s["questions"]) for s in db if s["type"] == "tf"), 61)
        self.assertEqual(sum(len(s["questions"]) for s in prog if s["type"] == "mcq"), 157)
        self.assertEqual(sum(len(s["questions"]) for s in prog if s["type"] == "tf"), 62)
        self.assertEqual(sum(len(c["sections"]) for c in courses.values()), 38)
        self.assertTrue(all(not course["sections"] for cid, course in courses.items() if cid not in ("db", "prog")))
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

    def test_duplicate_question_ids_are_rejected_across_sections(self):
        q = {"id": "same", "q": "Stem?", "options": ["A", "B"], "ans": 0}
        invalid = [{"id": "x", "title": "Course", "sections": [
            {"id": "s1", "title": "One", "type": "mcq", "questions": [q]},
            {"id": "s2", "title": "Two", "type": "mcq", "questions": [q]},
        ]}]
        with self.assertRaisesRegex(build_site.BuildError, "duplicate question id"):
            build_site.validate_data(invalid)


class SourceLayoutTests(unittest.TestCase):
    def test_uploaded_programming_pdf_is_preserved_as_a_source(self):
        pdf = ROOT / "sources/بنك-أسئلة-تصميم-برامج-الحاسب-الآلي-الفاينل.pdf"
        self.assertTrue(pdf.is_file())
        self.assertTrue(pdf.read_bytes().startswith(b"%PDF-"))

    def test_declared_build_sources_exist_and_are_nonempty(self):
        for relative in build_site.STYLE_SOURCES + build_site.SCRIPT_SOURCES:
            path = ROOT / "src" / relative
            self.assertTrue(path.is_file(), relative)
            self.assertTrue(path.read_text(encoding="utf-8").strip(), relative)
        for relative in (*build_site.FONT_SOURCES, build_site.GRID_SOURCE):
            self.assertTrue((ROOT / "src" / relative).is_file(), relative)

    def test_local_fonts_and_grid_are_embeddable_assets(self):
        self.assertTrue(build_site.asset_data_uri(build_site.FONT_SOURCES[0], "font/woff2", b"wOF2").startswith("data:font/woff2;base64,"))
        self.assertTrue(build_site.asset_data_uri(build_site.GRID_SOURCE, "image/svg+xml", b"<svg").startswith("data:image/svg+xml;base64,"))
        grid = (ROOT / "src" / build_site.GRID_SOURCE).read_text(encoding="utf-8")
        base = (ROOT / "src/styles/base.css").read_text(encoding="utf-8")
        self.assertIn('stroke-width="1.5"', grid)
        self.assertNotIn("radialGradient", grid)
        self.assertNotIn("<mask", grid)
        self.assertIn('url("__GRID_BACKGROUND__")', base)
        self.assertIn("linear-gradient(135deg", base)
        self.assertIn("animation:grid-drift 60s linear infinite", base)
        self.assertIn("to{background-position:400px 400px,center}", base)
        self.assertIn("@media (prefers-reduced-motion: reduce)", (ROOT / "src/styles/responsive.css").read_text(encoding="utf-8"))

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
        self.assertLess((ROOT / "index.html").stat().st_size, 900 * 1024)

    def test_cache_version_covers_shell_worker_and_every_lazy_payload(self):
        with tempfile.TemporaryDirectory() as folder:
            capture = Path(folder) / "capture.webp"
            capture.write_bytes(b"capture-v1")
            scripts = [(Path("db.deck.js"), "deck-v1")]
            original = build_site.compute_build_id("shell-v1", "worker-v1", scripts, [capture])
            changed = {
                build_site.compute_build_id("shell-v2", "worker-v1", scripts, [capture]),
                build_site.compute_build_id("shell-v1", "worker-v2", scripts, [capture]),
                build_site.compute_build_id("shell-v1", "worker-v1", [(Path("db.deck.js"), "deck-v2")], [capture]),
            }
            capture.write_bytes(b"capture-v2")
            changed.add(build_site.compute_build_id("shell-v1", "worker-v1", scripts, [capture]))
            self.assertRegex(original, r"^[0-9a-f]{12}$")
            self.assertNotIn(original, changed)
            self.assertEqual(len(changed), 4)

    def test_template_has_one_slot_for_each_inline_bundle(self):
        template = (ROOT / "src/app_template.html").read_text(encoding="utf-8")
        self.assertEqual(template.count("__CSS_BUNDLE__"), 1)
        self.assertEqual(template.count("__JS_BUNDLE__"), 1)
        self.assertEqual(template.count("<style>"), 1)
        self.assertEqual(template.count("<script>"), 1)


if __name__ == "__main__":
    unittest.main()
