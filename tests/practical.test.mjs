/* Practical lab hub + integrated presentation reader contracts. */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  group, it, assert, eq, includes, excludes,
  boot, ev, ROOT, clickCourse, text,
} from './harness.mjs';

const DECK_SOURCE = {
  db: readFileSync(join(ROOT, 'src/practical/db.deck.js'), 'utf8'),
  prog: readFileSync(join(ROOT, 'src/practical/prog.deck.js'), 'utf8'),
};

function labBoot(options = {}) {
  const context = boot(options);
  // jsdom reports scrollTo as "not implemented" through VirtualConsole; the
  // browser API itself is irrelevant to these DOM/behaviour assertions.
  context.window.scrollTo = () => {};
  if (options.loadDecks !== false) {
    context.window.eval(DECK_SOURCE.db);
    context.window.eval(DECK_SOURCE.prog);
  }
  return context;
}

function key(window, value, target = null) {
  const event = new window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true });
  (target || window.document).dispatchEvent(event);
  return event;
}

function openDeck(window, id, index = 0) {
  ev(window, `openPresentation(${JSON.stringify(id)}, ${index})`);
}

group('PRACTICAL · discovery and lazy loading', () => {
  it('adds العملي to the MIS home only and opens a two-deck department page', () => {
    const { document, window } = labBoot();
    const launch = document.querySelector('#openPracticalBtn');
    assert(launch, 'MIS practical launch missing');
    launch.click();
    eq(ev(window, 'state.view'), 'practical');
    eq(document.querySelector('#practicalTitle').textContent, 'العملي');
    eq(document.querySelectorAll('[data-practical-card]').length, 2);
    includes(text(document), 'نظم المعلومات الأعمال');
    includes(text(document), '65');
    includes(document.title, 'العملي');
    eq(document.querySelector('iframe'), null, 'decks must live inside the site, not an external iframe');

    ev(window, 'goHome()');
    const selector = document.querySelector('#specialtySelect');
    selector.value = 'commerce';
    selector.dispatchEvent(new window.Event('change', {bubbles:true}));
    eq(document.querySelector('#openPracticalBtn'), null, 'commerce must not show an MIS-only lab');
  });

  it('links each supported course directly to its matching practical deck', () => {
    const { document, window } = labBoot();
    clickCourse(document, 'db');
    assert(document.querySelector('#coursePracticalBtn'), 'database practical shortcut missing');
    document.querySelector('#coursePracticalBtn').click();
    eq(ev(window, 'state.view'), 'presentation');
    eq(ev(window, 'practical.deckId'), 'db');
    includes(document.querySelector('#prSlideTitle').textContent, 'بيانات');
  });

  it('keeps deck payloads out of initial boot and registers the lazy classic script on demand', async () => {
    const { document, window } = labBoot({ loadDecks: false });
    eq(document.querySelector('script[data-practical-loader]'), null);
    document.querySelector('#openPracticalBtn').click();
    document.querySelector('[data-practical-open="db"]').click();
    const loader = document.querySelector('script[data-practical-loader="db"]');
    assert(loader, 'opening a deck should append its lazy script');
    eq(loader.getAttribute('src'), 'src/practical/db.deck.js');
    includes(document.querySelector('.pr-load-state').textContent, 'بنجهّز');

    window.eval(DECK_SOURCE.db);
    loader.onload();
    await new Promise(resolve => setTimeout(resolve, 0));
    eq(document.querySelector('script[data-practical-loader]'), null, 'loader element should clean itself up');
    eq(document.querySelector('#prCounter').textContent, '01 / 33');
    eq(ev(window, 'practicalData.db.slides.length'), 33);
  });

  it('shows a recoverable Arabic state if a deck cannot load', async () => {
    const { document } = labBoot({ loadDecks: false });
    document.querySelector('#openPracticalBtn').click();
    document.querySelector('[data-practical-open="prog"]').click();
    document.querySelector('script[data-practical-loader="prog"]').onerror();
    await new Promise(resolve => setTimeout(resolve, 0));
    includes(document.querySelector('.pr-load-state').textContent, 'تعذّر تحميل العرض');
    assert(document.querySelector('#prRetry'), 'retry action missing');
    assert(document.querySelector('#prLoadingBack'), 'way back to the hub missing');
  });
});

group('PRACTICAL · slide reader', () => {
  it('renders all 65 slides with local captures and no runtime placeholders', () => {
    const { document, window, errors } = labBoot();
    for (const [id, count] of [['db', 33], ['prog', 32]]) {
      openDeck(window, id);
      for (let index = 0; index < count; index++) {
        ev(window, `practicalGoTo(${index})`);
        const expected = ev(window, `practicalData.${id}.slides[${index}].title`);
        eq(document.querySelector('#prSlideTitle').textContent, expected, `${id} slide ${index + 1}`);
        eq(document.querySelectorAll('[data-practical-slide]').length, count, 'overview count');
        excludes(document.querySelector('#prContent').textContent, 'undefined');
        excludes(document.querySelector('#prContent').textContent, 'NaN');
        const capture = document.querySelector('#prShotImg');
        if (capture) {
          const relative = capture.getAttribute('src');
          assert(relative.startsWith('src/practical/assets/') && relative.endsWith('.webp'), relative);
          assert(existsSync(join(ROOT, relative)), `missing ${relative}`);
        }
      }
    }
    eq(errors.length, 0, errors.map(error => error.message).join('\n'));
  });

  it('reveals multi-point slides one step at a time and restores points when going back', () => {
    const { document, window } = labBoot();
    openDeck(window, 'db', 1);
    eq(document.querySelectorAll('.pr-step:not(.shown)').length, 3);
    includes(document.querySelector('#prNextLabel').textContent, '1 من 3');
    document.querySelector('#prNext').click();
    eq(ev(window, 'practical.idx'), 1, 'revealing a point must not change the slide');
    eq(document.querySelectorAll('.pr-step:not(.shown)').length, 2);
    document.querySelector('#prNext').click();
    document.querySelector('#prNext').click();
    eq(document.querySelectorAll('.pr-step:not(.shown)').length, 0);
    document.querySelector('#prNext').click();
    eq(ev(window, 'practical.idx'), 2);
    document.querySelector('#prPrev').click();
    eq(ev(window, 'practical.idx'), 1);
    eq(document.querySelectorAll('.pr-step:not(.shown)').length, 0, 'previous slide should be fully readable');
  });

  it('honours reduced-motion by showing every point immediately', () => {
    const { document, window } = labBoot();
    window.matchMedia = () => ({ matches: true });
    openDeck(window, 'prog', 1);
    eq(document.querySelectorAll('.pr-step:not(.shown)').length, 0);
    document.querySelector('#prNext').click();
    eq(ev(window, 'practical.idx'), 2);
  });

  it('opens overview and speaker notes as focus-managed dialogs and closes with Escape', () => {
    const { document, window } = labBoot();
    openDeck(window, 'db', 4);
    const overviewButton = document.querySelector('#prOverview');
    overviewButton.click();
    const overview = document.querySelector('#prModal-overview');
    eq(overview.hidden, false);
    eq(document.querySelector('[data-practical-slide].current').dataset.practicalSlide, '4');
    eq(document.activeElement, document.querySelector('[data-practical-slide].current'));
    key(window, 'Escape');
    eq(overview.hidden, true);
    eq(document.activeElement, overviewButton, 'focus should return to the opener');

    key(window, 's');
    const notes = document.querySelector('#prModal-notes');
    eq(notes.hidden, false);
    includes(document.querySelector('#prNotesText').textContent, 'الصف');
    key(window, 'Escape');
    eq(notes.hidden, true);
  });

  it('supports keyboard navigation while leaving form controls and code scrolling alone', () => {
    const { document, window } = labBoot();
    openDeck(window, 'prog', 1);
    key(window, 'ArrowRight');
    eq(document.querySelectorAll('.pr-step:not(.shown)').length, 2);
    key(window, 'o');
    eq(document.querySelector('#prModal-overview').hidden, false);
    key(window, 'Escape');

    openDeck(window, 'prog', 11);
    const input = document.querySelector('#prCalcA');
    input.focus();
    key(window, 'ArrowRight', input);
    eq(ev(window, 'practical.idx'), 11, 'typing context must not advance slides');
    eq(input.value, '12');
  });

  it('gives instant quiz feedback, retry, completion, and restored answer state', () => {
    const { document, window } = labBoot();
    openDeck(window, 'db', 4);
    const options = [...document.querySelectorAll('[data-practical-answer]')];
    options[1].click();
    assert(options[1].classList.contains('is-wrong'));
    eq(options[1].getAttribute('aria-checked'), 'true');
    eq(options[1].querySelector('.pr-answer-mark').textContent, '✕');
    includes(document.querySelector('#prQuizFeedback').textContent, 'حاول');

    options[0].click();
    assert(options[0].classList.contains('is-correct'));
    eq(options[0].querySelector('.pr-answer-mark').textContent, '✓');
    eq(options[0].getAttribute('aria-disabled'), 'true');
    includes(document.querySelector('#prQuizFeedback').textContent, 'صحيح');
    ev(window, 'practicalGoTo(5)');
    ev(window, 'practicalGoTo(4)');
    assert(document.querySelector('[data-practical-answer="0"]').classList.contains('is-correct'));
  });

  it('navigates original lab photos and opens the zoom viewer with working zoom controls', () => {
    const { document, window } = labBoot();
    openDeck(window, 'db', 3);
    eq(document.querySelector('#prShotImg').getAttribute('src'), 'src/practical/assets/db-04-01.webp');
    eq(document.querySelector('#prPhotoPrev').disabled, true);
    document.querySelector('#prPhotoNext').click();
    eq(document.querySelector('#prShotImg').getAttribute('src'), 'src/practical/assets/db-04-02.webp');
    eq(document.querySelector('#prPhotoCount').textContent, '2 / 3');
    const opener = document.querySelector('#prOpenShot');
    opener.click();
    eq(document.querySelector('#prModal-zoom').hidden, false);
    eq(document.querySelector('#prZoomImg').getAttribute('src'), 'src/practical/assets/db-04-02.webp');
    document.querySelector('#prZoomPlus').click();
    eq(document.querySelector('#prZoomPercent').textContent, '150%');
    key(window, 'Escape');
    eq(document.querySelector('#prModal-zoom').hidden, true);
    eq(document.activeElement, opener);
  });

  it('navigates between captures inside zoom while preserving scale and syncing the slide', () => {
    const { document, window } = labBoot();
    openDeck(window, 'db', 3);
    const opener = document.querySelector('#prOpenShot');
    opener.click();
    const nav = document.querySelector('#prZoomPhotoNav');
    const previous = document.querySelector('#prZoomPhotoPrev');
    const next = document.querySelector('#prZoomPhotoNext');
    eq(nav.hidden, false);
    eq(document.querySelector('#prZoomPhotoCount').textContent, '1 / 3');
    eq(previous.disabled, true);
    eq(next.disabled, false);

    document.querySelector('#prZoomPlus').click();
    eq(document.querySelector('#prZoomPercent').textContent, '150%');
    next.click();
    eq(document.querySelector('#prModal-zoom').hidden, false, 'zoom must stay open');
    eq(document.querySelector('#prZoomImg').getAttribute('src'), 'src/practical/assets/db-04-02.webp');
    eq(document.querySelector('#prZoomPhotoCount').textContent, '2 / 3');
    eq(document.querySelector('#prZoomPercent').textContent, '150%', 'navigation preserves relative zoom');
    eq(document.querySelector('#prShotImg').getAttribute('src'), 'src/practical/assets/db-04-02.webp');
    eq(previous.disabled, false);

    key(window, 'ArrowRight', next);
    eq(document.querySelector('#prZoomImg').getAttribute('src'), 'src/practical/assets/db-04-03.webp');
    eq(document.querySelector('#prZoomPhotoCount').textContent, '3 / 3');
    eq(next.disabled, true);
    key(window, 'ArrowRight', next);
    eq(document.querySelector('#prZoomImg').getAttribute('src'), 'src/practical/assets/db-04-03.webp', 'last capture is a boundary');
    key(window, 'ArrowLeft', next);
    eq(document.querySelector('#prZoomImg').getAttribute('src'), 'src/practical/assets/db-04-02.webp');

    const view = document.querySelector('#prZoomView');
    view.focus();
    const panKey = key(window, 'ArrowRight', view);
    eq(panKey.defaultPrevented, false, 'a magnified focused image keeps native arrow panning');
    eq(document.querySelector('#prZoomImg').getAttribute('src'), 'src/practical/assets/db-04-02.webp');
    key(window, 'ArrowRight', next);
    key(window, 'Escape');
    eq(document.querySelector('#prShotImg').getAttribute('src'), 'src/practical/assets/db-04-03.webp');
    eq(document.querySelector('#prPhotoCount').textContent, '3 / 3');
    eq(document.activeElement, opener);

    openDeck(window, 'prog', 13);
    document.querySelector('#prOpenShot').click();
    eq(document.querySelector('#prZoomPhotoNav').hidden, true, 'single-capture slides need no gallery controls');
    eq(document.querySelector('#prZoomPhotoPrev').disabled, true);
    eq(document.querySelector('#prZoomPhotoNext').disabled, true);
    key(window, 'ArrowRight');
    eq(ev(window, 'practical.idx'), 13, 'photo keys must not turn into slide navigation');
    eq(document.querySelector('#prModal-zoom').hidden, false);
  });

  it('toggles single-card explanations accessibly', () => {
    const { document, window } = labBoot();
    openDeck(window, 'db');
    const index = ev(window, `practicalData.db.slides.findIndex(s => s.cards.length === 1 && !['cover','end'].includes(s.kind))`);
    assert(index >= 0, 'fixture needs a single-card slide');
    ev(window, `practicalGoTo(${index})`);
    const reveal = document.querySelector('.pr-reveal');
    eq(reveal.getAttribute('aria-expanded'), 'false');
    reveal.click();
    eq(reveal.getAttribute('aria-expanded'), 'true');
    assert(reveal.classList.contains('open'));
  });
});

group('PRACTICAL · educational simulations', () => {
  it('runs every SQL simulator option against the teaching rows', () => {
    const { document, window } = labBoot();
    openDeck(window, 'db', 22);
    const select = document.querySelector('#prSqlQuery');
    const run = value => { select.value = value; select.onchange(); };
    eq(document.querySelectorAll('#prSqlResult tbody tr').length, 3);
    run('where');
    eq(document.querySelectorAll('#prSqlResult tbody tr').length, 2);
    includes(document.querySelector('#prSqlCode').textContent, 'price < 7000');
    run('and');
    eq(document.querySelectorAll('#prSqlResult tbody tr').length, 2);
    run('sort');
    eq([...document.querySelectorAll('#prSqlResult tbody tr td:last-child')].map(td => td.textContent), ['9000', '6500', '800']);
    run('distinct');
    eq(document.querySelectorAll('#prSqlResult tbody tr').length, 2);
    eq(document.querySelectorAll('#prSqlResult th').length, 1);
  });

  it('runs the welcome event and calculator edge cases', () => {
    const { document, window } = labBoot();
    openDeck(window, 'prog', 6);
    document.querySelector('#prWelcomeBtn').click();
    includes(document.querySelector('#prWelcomeOut').textContent, 'أهلًا');

    openDeck(window, 'prog', 11);
    document.querySelector('#prCalcOp').value = '÷';
    document.querySelector('#prCalcRun').click();
    eq(document.querySelector('#prCalcResult').textContent, 'الناتج: 4');
    document.querySelector('#prCalcB').value = '0';
    document.querySelector('#prCalcRun').click();
    eq(document.querySelector('#prCalcResult').textContent, 'لا يمكن القسمة على صفر');
    document.querySelector('#prCalcA').value = '';
    document.querySelector('#prCalcRun').click();
    eq(document.querySelector('#prCalcResult').textContent, 'اكتب رقمين صالحين');
  });

  it('checks grade boundaries and validates profile dates without injecting input HTML', () => {
    const { document, window } = labBoot();
    openDeck(window, 'prog', 20);
    const grade = document.querySelector('#prGradeInput');
    const gradeRun = document.querySelector('#prGradeRun');
    grade.value = '50'; gradeRun.click();
    eq(document.querySelector('#prGradeResult').textContent, 'مقبول');
    grade.value = '85'; gradeRun.click();
    eq(document.querySelector('#prGradeResult').textContent, 'امتياز');
    grade.value = '101'; gradeRun.click();
    includes(document.querySelector('#prGradeResult').textContent, 'صالحة');

    openDeck(window, 'prog', 29);
    document.querySelector('#prProfileName').value = '<img src=x onerror=alert(1)>';
    document.querySelector('#prProfileAddress').value = 'عنوان تجريبي';
    document.querySelector('#prProfileDay').value = '31';
    document.querySelector('#prProfileMonth').value = '2';
    document.querySelector('#prProfileRun').click();
    includes(document.querySelector('#prProfileResult').textContent, 'غير موجود');
    document.querySelector('#prProfileDay').value = '20';
    document.querySelector('#prProfileYear').value = '2020';
    document.querySelector('#prProfileRun').click();
    includes(document.querySelector('#prProfileResult').textContent, '20/2/2020');
    eq(document.querySelector('#prProfileResult img'), null, 'profile text must never become HTML');
  });
});

group('PRACTICAL · persistence, theme and safety', () => {
  it('resumes at the saved slide after a reload and preserves furthest progress on restart', () => {
    const first = labBoot();
    openDeck(first.window, 'db', 6);
    const raw = first.window.localStorage.getItem('qb.practical.v1');
    assert(raw, 'progress was not saved');

    const second = labBoot({ storage: { 'qb.practical.v1': raw, 'qb.specialty': JSON.stringify('mis') } });
    eq(ev(second.window, `practicalDeckProgress('db').slide`), 6);
    ev(second.window, 'openPractical()');
    includes(second.document.querySelector('[data-practical-card="db"]').textContent, 'وصلت للشريحة 7');
    second.document.querySelector('[data-practical-open="db"]').click();
    eq(ev(second.window, 'practical.idx'), 6);

    ev(second.window, 'practicalGoTo(32)');
    eq(ev(second.window, `practicalDeckProgress('db').completed`), true);
    ev(second.window, `openPresentation('db', 0)`);
    eq(ev(second.window, `practicalDeckProgress('db').maxSeen`), 32, 'restart must not erase furthest progress');
    eq(ev(second.window, `practicalDeckProgress('db').completed`), true);
  });

  it('clamps malformed stored progress instead of crashing', () => {
    const { window } = labBoot({ seed: {
      'qb.practical.v1': { decks: { db: { slide: -90, maxSeen: 'broken', started: false } } },
    } });
    eq(ev(window, `practicalDeckProgress('db')`), { slide: 0, maxSeen: 0, started: false, completed: false });
  });

  it('escapes deck titles, cards, quizzes, notes and sources at the shared choke point', () => {
    const { document, window } = labBoot();
    const payload = '<img src=x onerror=alert(1)>';
    ev(window, `(() => {
      const s = practicalData.db.slides[1];
      s.title = ${JSON.stringify(payload)};
      s.desc = ${JSON.stringify(payload)};
      s.cards[0][0] = ${JSON.stringify(payload)};
      s.notes = ${JSON.stringify(payload)};
      s.source = ${JSON.stringify(payload)};
    })()`);
    openDeck(window, 'db', 1);
    eq(document.querySelector('#prContent img'), null);
    includes(document.querySelector('#prSlideTitle').textContent, payload);
    includes(document.querySelector('#prSource').textContent, payload);
    document.querySelector('#prSpeaker').click();
    eq(document.querySelector('#prNotesText img'), null);
    includes(document.querySelector('#prNotesText').textContent, payload);
  });

  it('inherits Cairo, brand tokens and the selected dark theme inside the reader', () => {
    const { document, window } = labBoot({ seed: { 'qb.theme': 'dark' } });
    openDeck(window, 'prog');
    eq(document.documentElement.getAttribute('data-theme'), 'dark');
    assert(document.body.classList.contains('practical-reader-mode'));
    includes(window.getComputedStyle(document.body).fontFamily, 'Cairo');
    const sheet = readFileSync(join(ROOT, 'index.html'), 'utf8');
    includes(sheet, '.pr-stage{');
    includes(sheet, '.practical-reader-mode .foot{display:none}');
    excludes(sheet, 'Kufam');
    excludes(DECK_SOURCE.db + DECK_SOURCE.prog, 'https://gsap.com');
    document.querySelector('#themeBtn').click();
    eq(document.documentElement.getAttribute('data-theme'), 'light');
    eq(document.querySelector('#prSlideTitle') !== null, true, 'theme toggle must not destroy reader state');
  });
});
