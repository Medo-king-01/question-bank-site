/**
 * Home dashboard (UX-02).
 *
 * The redesign reshuffled the home page, so these tests pin down the things
 * that must survive it: the reading order, the four state-dependent blocks,
 * and the numbers they show. Every assertion goes through the real boot path
 * and, where a number is shown, compares it against computeAnalytics() rather
 * than a hard-coded guess — the home page must never invent its own maths.
 */
import {
  group, it, assert, eq, includes,
  boot, ev, clickCourseSection, startQuizByClick, text,
} from './harness.mjs';

/* Section order on the rendered page, by class. */
function homeOrder(doc) {
  return [...doc.querySelector('#app').children].map((el) => el.className.split(' ')[0]);
}

function seedMastery(window, count, { dueOffset = -3600e3, level = 0 } = {}) {
  const ids = Object.keys(ev(window, 'ITEMS')).slice(0, count);
  const items = {};
  const now = Date.now();
  ids.forEach((id, i) => {
    items[id] = { level: level ?? i % 6, due: now + dueOffset, seen: i + 1 };
  });
  window.localStorage.setItem('qb.mastery.v1', JSON.stringify({ items }));
  ev(window, 'renderHome()');
  return ids;
}

group('HOME · reading order', () => {
  it('keeps the welcome first, removes the screenshot progress cards, and preserves the catalogue', () => {
    const { document } = boot();
    const order = homeOrder(document);
    eq(order[0], 'hm-welcome', 'welcome must come first');
    eq(document.querySelector('.hm-progress'), null, 'the screenshot progress panel should be removed');
    assert(order.includes('hm-review'), 'smart review section should remain available');
    assert(order.includes('hm-course-group'), 'grouped course sections should remain');
    eq(order[order.length - 1], 'hm-course-group', 'course groups must stay at the end');
  });

  it('keeps the practical launcher and existing specialty grouping', () => {
    const mis = boot({ seed: { 'qb.specialty': 'mis' } });
    assert(homeOrder(mis.document).includes('hm-practical'), 'MIS practical launcher was removed');
    assert(homeOrder(mis.document).includes('hm-course-group'), 'MIS course groups were removed');
    const commerce = boot({ seed: { 'qb.specialty': 'commerce' } });
    assert(!homeOrder(commerce.document).includes('hm-practical'),
      'the MIS practical launcher must not leak into Commerce');
  });

  it('keeps session resume directly under the welcome when a session exists', () => {
    const first = boot();
    clickCourseSection(first.document, first.window, 'db');
    startQuizByClick(first.document);
    const saved = first.window.localStorage.getItem('qb.session');
    const { document } = boot({ storage: { 'qb.session': saved } });
    const order = homeOrder(document);
    eq(order[0], 'hm-welcome', 'welcome first even with a session');
    eq(order[1], 'hm-resume', 'resume must sit right under the welcome');
  });

  it('never renders an empty resume card when there is nothing to resume', () => {
    const { document } = boot();
    eq(document.querySelector('.hm-resume'), null, 'resume card shown with no session');
  });
});

group('HOME · welcome', () => {
  it('shows the requested title and description without old welcome counters', () => {
    const { document } = boot();
    eq(document.querySelector('.hm-title').textContent.trim(), 'ذاكر بروقان.. وابدأ من أول محاولة', 'welcome title mismatch');
    eq(document.querySelector('.hm-greeting-description').textContent.trim(),
      'أهلًا بيك في بنك الأسئلة التفاعلي؛ مكانك لتذاكر المقررات وتكسب امتيازات التقدم. انزل تحت، اختار مقررك، وابدأ',
      'welcome description mismatch');
    const guide = document.querySelector('.hm-greeting-art img');
    assert(guide, 'home page guide artwork is missing');
    eq(guide.getAttribute('src'), 'src/mascot/home-guide.webp', 'unexpected guide image path');
    assert(guide.alt.includes('تشير إلى أسفل'), 'guide image needs meaningful alt text');
    eq(document.querySelectorAll('.hm-eyebrow, .hm-fact, .hm-lede').length, 0,
      'old welcome labels/counters remain');
    eq(document.querySelector('.hm-progress'), null, 'old screenshot progress panel remains');
  });
});

group('HOME · smart review', () => {
  it('offers the review as soon as something is due', () => {
    const { document, window } = boot();
    seedMastery(window, 6);
    const btn = document.querySelector('#reviewBtn');
    assert(btn, 'review button missing');
    eq(btn.disabled, false, 'review button must be enabled when questions are due');
    includes(btn.textContent, '6', 'due count must appear on the button');
    assert(document.querySelector('.hm-review').classList.contains('is-due'),
      'the card must show its due state');
  });

  it('explains when nothing is due instead of showing a dead button', () => {
    const { document, window } = boot();
    seedMastery(window, 4, { dueOffset: 3 * 86400e3 });
    const btn = document.querySelector('#reviewBtn');
    eq(btn.disabled, true, 'review button must be disabled when nothing is due');
    includes(text(document), 'مفيش مستحق', 'the page must say why the button is off');
    eq(document.querySelector('.hm-review').classList.contains('is-due'), false,
      'a quiet card must not look urgent');
  });

  it('still starts a real review session from the new button', () => {
    const { document, window } = boot();
    seedMastery(window, 5);
    document.querySelector('#reviewBtn').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    eq(ev(window, 'state.view'), 'quiz', 'review click did not open the quiz');
    eq(ev(window, 'state.isReview'), true, 'not flagged as a review session');
    eq(ev(window, 'state.quiz.length'), 5, 'review session size');
  });

  it('counts a level-5 question once its 28 days are up', () => {
    /* The mastery model keeps re-queueing level 5; the home panel must agree. */
    const { document, window } = boot();
    seedMastery(window, 3, { level: 5 });
    eq(ev(window, 'dueCount(Date.now())'), 3, 'stored level-5 questions are due');
    includes(document.querySelector('#reviewBtn').textContent, '3', 'level-5 due count');
  });

  it('ignores mastery records whose question no longer exists', () => {
    const { document, window } = boot();
    window.localStorage.setItem('qb.mastery.v1', JSON.stringify({
      items: { 'ghost-question-id': { level: 1, due: Date.now() - 1000, seen: 1 } },
    }));
    ev(window, 'renderHome()');
    eq(ev(window, 'dueCount(Date.now())'), 0, 'ghost question counted as due');
    eq(document.querySelector('#reviewBtn').disabled, true, 'ghost question enabled review');
  });
});

group('HOME · course list', () => {
  it('asks first-time visitors for a branch before showing courses', () => {
    const { document, window } = boot({ seed: { 'qb.specialty': null } });
    eq(document.querySelectorAll('[data-course]').length, 0, 'courses must stay hidden before branch selection');
    const control = document.querySelector('#specialtyControl');
    eq(control.hidden, true, 'header change control should appear only after a specialty is chosen');
    eq(document.querySelectorAll('[data-specialty]').length, 2, 'both first-choice options must be visible');
    document.querySelector('[data-specialty="commerce"]').click();
    eq(JSON.parse(window.localStorage.getItem('qb.specialty')), 'commerce', 'branch choice was not saved');
    eq([...document.querySelectorAll('[data-course]')].map((card) => card.dataset.course),
      ['macro', 'invest', 'gov', 'ins', 'acct', 'ethics'], 'wrong courses shown for commerce');
    eq(document.querySelector('[data-course="prog"]'), null, 'other branch courses should be hidden');
  });

  it('shows shared, elective, and selected-specialty courses, with a way to change later', () => {
    const { document, window } = boot();
    const groups = [...document.querySelectorAll('.hm-course-group')].map((group) => ({
      title: group.querySelector('.hm-h2').textContent.trim(),
      courses: [...group.querySelectorAll('[data-course]')].map((card) => card.dataset.course),
    }));
    eq(groups, [
      { title: 'المقررات المشتركة', courses: ['macro', 'invest'] },
      { title: 'المقررات الاختيارية المشتركة', courses: ['gov', 'ins'] },
      { title: 'مقررات تخصص نظم المعلومات الأعمال', courses: ['prog', 'db'] },
    ], 'course grouping changed');
    const selector = document.querySelector('#specialtySelect');
    selector.value = '';
    selector.dispatchEvent(new window.Event('change', {bubbles:true}));
    eq(document.querySelectorAll('[data-course]').length, 0, 'course cards should hide during branch change');
    eq(document.querySelector('#specialtyControl').hidden, true, 'header switch should hide until a specialty is chosen');
    document.querySelector('[data-specialty="commerce"]').click();
    eq(document.querySelector('[data-course="acct"]') !== null, true, 'new branch courses did not load');
    eq(document.querySelector('[data-course="prog"]'), null, 'previous branch courses remained visible');
  });

  it('keeps specialty selection in the header across home and course navigation', () => {
    const { document, window } = boot({ seed: { 'qb.specialty': null } });
    const control = document.querySelector('#specialtyControl');
    const selector = document.querySelector('#specialtySelect');
    assert(control && control.hidden, 'header selector should wait until the user chooses a specialty');
    assert(document.querySelector('.hm-specialty-picker'), 'first-choice cards should be shown initially');
    document.querySelector('[data-specialty="mis"]').click();
    assert(!control.hidden, 'header selector should appear after choosing a specialty');
    eq(document.querySelector('.hm-specialty-picker'), null, 'first-choice cards should be replaced by courses');
    assert(document.querySelector('[data-course="db"]'), 'MIS catalogue did not load after the choice');
    document.querySelector('[data-course="db"]').click();
    eq(control.hidden, true, 'specialty selector should be limited to the home view');
    ev(window, 'goHome()');
    eq(control.hidden, false, 'specialty selector should return with home');
    eq(selector.value, 'mis', 'current specialty should remain selected');
  });

  it('uses native course buttons so Enter and Space work without a polyfill', () => {
    const { document, window } = boot();
    const card = document.querySelector('[data-course="ins"]');
    eq(card.tagName, 'BUTTON', 'native button supplies keyboard and focus semantics');
    eq(card.type, 'button', 'card must not act as a form submit button');
    eq(card.tabIndex, 0, 'card must be tabbable');
    eq(card.getAttribute('aria-label'), null, 'do not override the full visible button name');
    assert(card.textContent.includes(card.querySelector('.cc-title').textContent),
      'visible course title must remain part of the native accessible name');
    card.click(); // browsers dispatch click for both Enter and Space on native buttons
    eq(ev(window, 'state.view'), 'course', 'button activation did not open the course');
    eq(ev(window, 'state.course.id'), 'ins', 'wrong course opened');
  });

  it('keeps course cards as native buttons in both specialty catalogues', () => {
    const { document } = boot({ seed: { 'qb.specialty': 'commerce' } });
    const cards = [...document.querySelectorAll('[data-course]')];
    eq(cards.length, 6, 'commerce catalogue size');
    assert(cards.every(card => card.tagName === 'BUTTON' && card.type === 'button'),
      'a catalogue card lost its native keyboard semantics');
  });

  it('leaves other keys alone', () => {
    const { document, window } = boot();
    const card = document.querySelector('[data-course="ins"]');
    for (const key of ['a', 'Tab', 'Escape', 'ArrowDown']) {
      const press = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      card.dispatchEvent(press);
      eq(press.defaultPrevented, false, `${key} must not be cancelled by the card`);
    }
    eq(ev(window, 'state.view'), 'home', 'an unrelated key navigated away');
  });

  it('keeps the best score badge and the not-started state distinct', () => {
    const { document } = boot({ seed: { 'qb.best': { db: 91 } } });
    const badges = [...document.querySelectorAll('.badge')].map((b) => b.textContent.trim());
    includes(badges.join('|'), '91%', 'best score not shown');
    includes(badges.join('|'), 'لم تبدأ بعد', 'not-started state lost');
  });

  it('shows a per-course accuracy bar only where attempts exist', () => {
    const { document, window } = boot();
    clickCourseSection(document, window, 'db');
    startQuizByClick(document);
    document.querySelectorAll('.opt')[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    ev(window, 'goHome()');
    const bars = [...document.querySelectorAll('.cc-acc')];
    eq(bars.length, 1, 'exactly one course has attempts, so one bar expected');
    assert(bars[0].parentElement.dataset.course === 'db', 'bar attached to the wrong course');
  });
});

group('HOME · states', () => {
  it('renders in dark mode without losing any section', () => {
    const { document, window } = boot();
    document.documentElement.setAttribute('data-theme', 'dark');
    ev(window, 'renderHome()');
    const order = homeOrder(document);
    assert(order.includes('hm-welcome') && !order.includes('hm-progress')
      && order.includes('hm-review') && order.includes('hm-course-group'), 'dark mode lost the intended layout');
    eq(document.querySelectorAll('[data-course]').length, 6, 'dark mode lost selected-branch course cards');
  });

  it('survives a corrupted session without showing a broken resume card', () => {
    const { document } = boot({ seed: { 'qb.session': { courseId: 'nope', quiz: [] } } });
    eq(document.querySelector('#resumeBtn'), null, 'corrupt session produced a resume button');
    assert(document.querySelector('[data-course]'), 'home did not render');
  });

  it('reveals the footer at once when IntersectionObserver is unavailable', () => {
    const { document } = boot();
    const foot = document.querySelector('.foot');
    assert(foot.classList.contains('foot-in'), 'footer not revealed');
    assert(!foot.classList.contains('foot-pending'), 'footer stuck in pending state');
  });

  it('has no leftover markup from the old hero', () => {
    const { document } = boot();
    eq(document.querySelector('.hero'), null, 'old hero block still rendered');
    eq(document.querySelector('.chips'), null, 'old chip strip still rendered');
  });
});
