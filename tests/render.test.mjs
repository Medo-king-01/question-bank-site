/** Render/layout source checks for the focused welcome panel and retained page shell.
 * NOTE (F22): these are CSS contract tests (exact-string assertions over the
 * shipped stylesheets), not rasterized layout renders — there is no browser
 * in CI. The retired Pillow mini-engine lives in scripts/archive/. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { group, it, assert, includes, ROOT } from './harness.mjs';

const read = (path) => readFileSync(join(ROOT, path), 'utf8');

group('RENDER · mobile header fit', () => {
  it('keeps the specialty picker and header controls inside narrow viewports', () => {
    const css = read('src/styles/responsive.css');
    includes(css, '.brand span,.top .icon-btn .lbl{display:none}',
      'header labels should collapse on phone widths instead of forcing a wide row');
    const compact380 = css.lastIndexOf('@media(max-width:380px)');
    const compact340 = css.lastIndexOf('@media(max-width:340px)');
    const phone640 = css.lastIndexOf('@media(max-width:640px)');
    assert(compact380 > phone640, '380px rules must come after the broader phone sizing');
    assert(compact340 > compact380, 'the narrow-phone header rules must win the cascade');
    includes(css.slice(compact380), '.top-specialty select{width:102px',
      'specialty selector should shrink on narrow phones');
    includes(css.slice(compact340), '.top .brand-logo{width:34px;height:34px}',
      'very narrow screens need a compact brand mark');
    includes(css.slice(compact340), '.top-specialty select{width:88px}',
      'very narrow screens need a compact specialty selector');
  });
});

group('RENDER · welcome panel', () => {
  it('styles the requested message as a spacious responsive focal panel', () => {
    const css = read('src/styles/alignment.css');
    includes(css, '.hm-greeting{', 'greeting panel styles are missing');
    includes(css, 'min-height:clamp(280px,36vh,360px)', 'welcome panel needs breathing room');
    includes(css, 'font-size:clamp(23px,3.1vw,36px)', 'welcome type should scale across screens');
    includes(css, 'line-height:1.55', 'long Arabic copy needs comfortable line spacing');
    includes(css, 'text-wrap:balance', 'long welcome copy should wrap into balanced lines');
    includes(css, '.hm-greeting-description{', 'welcome description needs its own responsive style');
    includes(css, '.hm-greeting-art img{', 'home guide artwork needs responsive image styling');
    includes(css, 'grid-template-columns:minmax(0,1fr) minmax(190px,.62fr)', 'desktop hero should balance its copy and illustration');
    includes(css, '.hm-greeting-art img{width:auto;height:100%', 'mobile artwork should fit its compact hero slot');
    assert(!css.includes('.hm-title:after'), 'the heading should not add decorative underline rules');
  });

  it('moves specialty selection to the header and centers retained course cards', () => {
    const js = read('src/js/40-navigation-catalog.js');
    const template = read('src/app_template.html');
    const css = read('src/styles/alignment.css');
    assert(template.indexOf('id="specialtyControl"') < template.indexOf('id="anBtn"'),
      'specialty selection should sit in the header beside the brand');
    includes(js, "$('#specialtySelect').onchange", 'header specialty selector is not wired');
    includes(js, 'const specialtyPicker', 'initial specialty options should remain on the home page');
    includes(js, "$('#specialtyControl').hidden = !selectedSpecialty", 'header selector should follow the selected state');
    includes(css, 'justify-content:center;justify-items:stretch', 'course tiles should be centered as a group');
    includes(js, 'const resume = resumable', 'session resume should remain intact');
    includes(js, 'const reviewPanel', 'review panel should remain intact');
    includes(js, 'const practicalLaunch', 'practical launcher should remain intact');
  });

  it('keeps motion optional for visitors who request reduced motion', () => {
    const css = read('src/styles/polish.css');
    assert(/prefers-reduced-motion:\s*reduce/.test(css), 'reduced-motion support is missing');
    assert(css.includes('@media print'), 'print stylesheet missing');
    assert(css.includes('.quiz-jump'), 'print rules must hide floating quiz buttons');
  });

  it('prints a whole course as a clean A4 question sheet without answers', () => {
    const print = read('src/styles/polish.css');
    const study = read('src/styles/study.css');
    includes(print, '@page{size:A4', 'print sheet must declare an A4 page box');
    includes(print, '.print-sheet{display:block!important', 'the sheet must only render while printing');
    includes(print, 'body.printing-course #app', 'app chrome must be hidden when a course sheet prints');
    includes(print, '.prt-q{break-inside:avoid', 'questions must not split across pages');
    includes(print, '.prt-box{', 'paper choices need a printable checkbox');
    includes(print, '.prt-watermark span{', 'the owner watermark must print on the sheet');
    includes(print, '.prt-opts.two{display:grid', 'short choices should use two columns');
    includes(print, '.prt-site a,.prt-end a{', 'the site link must be a clickable anchor');
    includes(print, '.prt-fig img{', 'attached question figures must print');
    includes(print, 'body.print-zero-margin .print-sheet{', 'Chromium must drop its stamped URL without losing page margins');
    includes(study, '.print-sheet{display:none}', 'the sheet must stay hidden on screen');
    includes(study, '.print-cta{', 'course setup needs a print/PDF entry point');
  });
});

group('RENDER · site footer', () => {
  it('is a plain full-width bar in the site palette with no image and a gentle reveal', () => {
    const shell = read('src/styles/shell.css');
    const polish = read('src/styles/polish.css');
    const template = read('src/app_template.html');
    const footStart = template.indexOf('<footer class="foot">');
    const footHtml = template.slice(footStart, template.indexOf('</footer>', footStart));
    assert(footStart > -1, 'site footer markup is missing');
    assert(!footHtml.includes('<img'), 'the footer must stay text-and-icons only (no mascot image)');
    includes(shell, 'border-top:1px solid var(--line)', 'footer bar needs the standard top rule');
    includes(shell, 'color-mix(in srgb,var(--accent) 5%,var(--card))', 'footer tint must come from the site palette');
    includes(shell, '.footer-card{max-width:1160px', 'footer column should match the .wrap content width');
    includes(shell, '.footer-main{display:flex;flex-direction:column;align-items:center', 'footer content should stack in a centered column');
    assert(!footHtml.includes('>واتساب<'), 'visible WhatsApp word removed by owner request');
    includes(shell, '.wa-btn svg{width:27px;height:27px', 'WhatsApp icon should be large');
    includes(shell, '.wa-btn .num{font-size:19px', 'WhatsApp number should be large and readable');
    includes(shell, '.social-link.youtube:hover', 'YouTube brand hover fill missing');
    includes(shell, '.social-link.instagram:hover', 'Instagram brand hover fill missing');
    includes(shell, '.social-link.facebook:hover', 'Facebook brand hover fill missing');
    includes(polish, '.foot-pending .footer-card', 'footer reveal pending state missing');
    assert(!polish.includes('.footer-card:hover'), 'the transparent footer column must not float a card shadow');
  });
});
