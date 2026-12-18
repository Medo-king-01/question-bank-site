/**
 * Rendered-layout tests for the home progress block.
 *
 * The CSS tests next door prove what the stylesheet *says*. These prove what
 * the browser would actually *place*, by handing the real stylesheet to a
 * geometry engine (scripts/render_home_layout.py) that resolves the grid and
 * reports boxes. That engine also paints PNGs into docs/screenshots so a human
 * can look at the same numbers.
 *
 * This is the layer that catches "the CSS is right but the layout is wrong":
 * a pinned streak passed every stylesheet assertion and still rendered the
 * badge between two rows of statistics at 390px.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { group, it, assert, eq, ROOT } from './harness.mjs';

let report = null;

function renderReport() {
  if (report) return report;
  const out = execFileSync('python3', ['scripts/render_home_layout.py'], {
    cwd: ROOT, encoding: 'utf8', timeout: 300000,
  });
  report = JSON.parse(out.slice(out.indexOf('[')));
  return report;
}

const at = (report, width, theme) => {
  const row = report.find((r) => r.width === width && r.theme === theme);
  assert(row, `no render for ${width}px ${theme}`);
  return row;
};

group('RENDER · home progress block', () => {
  it('uses balanced centering without centering long reading text', () => {
    const css = readFileSync(join(ROOT, 'src/styles/alignment.css'), 'utf8');
    assert(/\.hm-welcome-copy[^}]*text-align:\s*center/.test(css), 'welcome copy is centered');
    assert(/\.hm-stat\{[^}]*text-align:\s*center/.test(css), 'progress metrics are centered');
    assert(/\.qtext[^}]*text-align:\s*right/.test(css), 'Arabic question text remains right-aligned');
    assert(/\.pr-slide-desc[^}]*text-align:\s*right/.test(css), 'long slide copy remains readable');
  });

  it('loads the polished visual system with restrained, accessible motion', () => {
    const css = readFileSync(join(ROOT, 'src/styles/polish.css'), 'utf8');
    assert(/@keyframes polish-enter/.test(css), 'page entrance motion is defined');
    assert(/@keyframes welcome-glow/.test(css), 'hero glow motion is defined');
    assert(/prefers-reduced-motion:\s*reduce/.test(css), 'motion respects reduced-motion preference');
    assert(/\.hm-stat:hover/.test(css) && /\.course-card:hover/.test(css),
      'dashboard and course cards include clear hover feedback');
  });

  it('keeps the welcome card inset and header controls usable at 320px', () => {
    const css = readFileSync(join(ROOT, 'src/styles/responsive.css'), 'utf8');
    const template = readFileSync(join(ROOT, 'src/app_template.html'), 'utf8');
    assert(/padding:\s*16px\s+16px\s+18px/.test(css),
      'mobile welcome text needs horizontal inset inside its rounded card');
    assert(/\.top\s+\.icon-btn\s+\.lbl\s*\{\s*display:\s*none\s*\}/.test(css),
      'narrow header should switch labeled controls to compact icon buttons');
    assert(/id="homeBtn"[^>]*aria-label="الصفحة الرئيسية"/.test(template),
      'compact home control must keep an accessible name');
  });

  it('renders every reviewed width in both themes', () => {
    const rows = renderReport();
    const wanted = [
      [1440, 'light'], [768, 'light'], [390, 'light'], [320, 'light'],
      [768, 'dark'], [390, 'dark'], [320, 'dark'],
    ];
    for (const [w, t] of wanted) {
      const row = at(rows, w, t);
      assert(row.image, `missing image path for ${w}px ${t}`);
    }
  });

  it('produces no overlapping boxes at any width', () => {
    /* The original defect in this area was an absolutely positioned pill
       sitting on top of a number. Overlap is now measured, not assumed away. */
    for (const row of renderReport()) {
      eq(row.collisions, [], `boxes overlap at ${row.width}px ${row.theme}`);
    }
  });

  it('keeps the statistics side by side and the badge underneath at phone widths', () => {
    for (const width of [390, 320]) {
      const row = at(renderReport(), width, 'light');
      eq(row.columns, 2, `${width}px phone must resolve to two columns`);
      eq(row.rows, 3, `${width}px phone: two stat rows plus the badge row`);
      eq(row.streak_below_all_stats, true,
        `${width}px phone: the badge must sit below every statistic`);
    }
  });

  it('keeps four statistics in one row and the badge underneath at 768px', () => {
    const row = at(renderReport(), 768, 'light');
    eq(row.columns, 4, 'tablet width fits four statistics');
    eq(row.rows, 2, 'one stat row plus the badge row');
    eq(row.streak_below_all_stats, true, 'the badge must sit below the statistics');
  });

  it('matches the same placement in dark mode', () => {
    for (const width of [768, 390, 320]) {
      const light = at(renderReport(), width, 'light');
      const dark = at(renderReport(), width, 'dark');
      eq(dark.columns, light.columns, `${width}px: themes must place the same columns`);
      eq(dark.rows, light.rows, `${width}px: themes must place the same rows`);
      eq(dark.streak_below_all_stats, true, `${width}px dark: badge must stay below`);
    }
  });

  it('keeps the badge readable on its own tint in both themes', () => {
    for (const row of renderReport()) {
      assert(row.contrast_badge >= 4.5,
        `${row.width}px ${row.theme}: badge contrast is ${row.contrast_badge}:1`);
      assert(row.contrast_number >= 4.5,
        `${row.width}px ${row.theme}: stat number contrast is ${row.contrast_number}:1`);
    }
  });

  it('reads gap, border and grid-column instead of assuming them', () => {
    /* The engine is not a browser: it models a slice of CSS. This check is the
       contract for that slice -- the arithmetic must respond to each property,
       so a stylesheet change cannot slip past the picture. */
    const out = execFileSync('python3',
      ['scripts/render_home_layout.py', '--self-check'],
      { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
    const parsed = JSON.parse(out);
    eq(parsed.ok, true, `engine self-check failed: ${JSON.stringify(parsed.problems)}`);
  });

  it('reports every declaration it had to assume', () => {
    /* An empty list means every value the engine needs came from the real
       stylesheet. A non-empty one is the honest admission that the picture is
       partly drawn from a default, and it should not go unnoticed. */
    for (const row of renderReport()) {
      eq(row.assumptions, [],
        `${row.width}px ${row.theme}: engine assumed ${JSON.stringify(row.assumptions)}`);
    }
  });

  it('takes the streak span from the declared grid-column', () => {
    for (const row of renderReport()) {
      const expected = row.streak_grid_column === '1/-1' ? row.columns : row.streak_span;
      eq(row.streak_span, expected,
        `${row.width}px: span ${row.streak_span} does not match ${row.streak_grid_column}`);
    }
  });

  it('writes the screenshots it claims to write', () => {
    for (const row of renderReport()) {
      const path = join(ROOT, row.image);
      assert(existsSync(path), `missing screenshot: ${row.image}`);
      assert(statSync(path).size > 2000, `screenshot is suspiciously small: ${row.image}`);
      const head = readFileSync(path).subarray(0, 8);
      assert(head.toString('hex').startsWith('89504e47'), `${row.image} is not a PNG`);
    }
  });
});
