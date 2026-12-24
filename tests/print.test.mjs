/**
 * Printing a course as a paper/PDF question sheet (no quiz, no answers).
 *
 * The sheet is built on demand from the real course data, appended only for
 * the print pass, and removed on afterprint. These tests drive the shipped
 * page through the same button a student clicks and stub window.print (jsdom
 * has no print dialog).
 */
import {
  group, it, assert, eq, includes,
  boot, ev, clickCourse,
} from './harness.mjs';

function openCourse(document, window, id = 'db') {
  clickCourse(document, id);
  const button = document.getElementById('printCourseBtn');
  assert(button, 'print button is missing from the course setup screen');
  return button;
}

function stubPrint(window) {
  let calls = 0;
  window.print = () => { calls++; };
  return () => calls;
}

function optionCount(win) {
  return ev(win, 'state.course.sections.reduce((n, s) => n + s.items.reduce((m, it) => m + it.opts.length, 0), 0)');
}

group('PRINT · course question sheet', () => {
  it('prints the whole course without starting a quiz and without answers', () => {
    const { document, window } = boot();
    const button = openCourse(document, window, 'db');
    const printed = stubPrint(window);
    const total = ev(window, 'state.course.sections.reduce((n, s) => n + s.items.length, 0)');
    const figures = ev(window, 'state.course.sections.reduce((n, s) => n + s.items.filter(it => it.fig).length, 0)');

    button.click();

    eq(printed(), 1, 'window.print must run exactly once');
    eq(ev(window, 'state.view'), 'course', 'printing must not start a quiz');
    eq(ev(window, 'state.quiz.length'), 0, 'printing must not build a quiz pool');
    const sheet = document.getElementById('printSheet');
    assert(sheet, 'the print sheet was not built');
    eq(sheet.querySelectorAll('.prt-q').length, total, 'every course question must be on the sheet');
    eq(sheet.querySelectorAll('.prt-stem p').length, total, 'every question needs one stem');
    includes(sheet.textContent, 'بدون إجابات', 'the sheet must state that it has no answers');
    includes(sheet.textContent, ev(window, 'state.course.title'));
    assert(!sheet.querySelector('.feedback, .mark, .opt'), 'quiz answer UI leaked into the sheet');
    assert(!sheet.textContent.includes('الإجابة الصحيحة'), 'the correct answer leaked into the sheet');
    assert(!sheet.textContent.includes('✓'), 'answer marks leaked into the sheet');
    eq(sheet.querySelectorAll('.prt-fig img').length, figures, 'every attached figure must print with its question');
    includes(sheet.querySelector('.prt-meta').textContent, `${figures} شكلًا مطبوعًا`,
      'the header must state how many figures the printed copy carries');
    [...sheet.querySelectorAll('.prt-fig img')].forEach((img) => {
      eq(img.getAttribute('loading'), 'eager', 'figures must not be lazy-loaded for print');
      eq(img.getAttribute('decoding'), 'sync', 'figures must decode with the sheet, not after it');
    });
    eq(sheet.querySelectorAll('.prt-watermark span').length, 9, 'owner watermark should repeat across the page');
    assert([...sheet.querySelectorAll('.prt-watermark span')].every((s) => s.textContent === 'medo king'),
      'the watermark must carry the owner name');
    const links = [...sheet.querySelectorAll('a')];
    assert(links.length >= 2, 'the site link must be embedded in the file');
    links.forEach((a) => {
      eq(a.getAttribute('href'), 'https://medo-king-01.github.io/question-bank-site/');
      eq(a.getAttribute('dir'), 'ltr', 'the URL must not be reshaped by RTL text');
    });
    includes(sheet.textContent, 'medo-king-01.github.io/question-bank-site', 'the link must be visible as text');
    assert(document.body.classList.contains('printing-course'), 'print-only body class missing');
    includes(document.title, 'أسئلة للطباعة', 'the PDF file name source should carry the course title');

    window.dispatchEvent(new window.Event('afterprint'));

    eq(document.getElementById('printSheet'), null, 'the sheet must be removed after printing');
    assert(!document.body.classList.contains('printing-course'), 'print-only body class left behind');
    eq(document.title, 'بنك الأسئلة التفاعلي — الفاينل', 'document title must be restored');
  });

  it('embeds figures, escapes stems, and lays short options out in two columns', () => {
    const { document, window } = boot();
    const button = openCourse(document, window, 'db');
    stubPrint(window);
    const figures = ev(window, 'state.course.sections.reduce((n, s) => n + s.items.filter(it => it.fig).length, 0)');
    const mcqOptions = ev(window, "state.course.sections.filter(s => s.type === 'mcq').reduce((n, s) => n + s.items.reduce((m, it) => m + it.opts.length, 0), 0)");
    /* Simulate hostile bank content: the print sheet must use esc(), like the app. */
    ev(window, `state.course.sections[0].items[0].q = '<img src=x onerror="alert(1)"> نص'`);

    button.click();
    const sheet = document.getElementById('printSheet');
    assert(sheet, 'the print sheet was not built');
    eq(sheet.querySelectorAll('.prt-box').length, optionCount(window), 'every option needs a checkbox');
    eq(sheet.querySelectorAll('.prt-key').length, mcqOptions, 'only multiple-choice options get letter keys');
    eq(sheet.querySelectorAll('.prt-fig img').length, figures, 'attached figures must be printed');
    sheet.querySelectorAll('.prt-fig img').forEach((img) => {
      assert(/^data:image\//.test(img.getAttribute('src')), 'printed figures must be embedded, not fetched');
    });
    assert(sheet.querySelectorAll('.prt-opts.two').length > 0, 'short choices should pair up to save paper');
    assert(sheet.querySelectorAll('.prt-opts:not(.two)').length > 0, 'long choices must stay full width');
    eq(sheet.querySelectorAll('img[src="x"]').length, 0, 'markup inside a question survived escaping');
    includes(sheet.textContent, '<img src=x', 'the escaped stem must print verbatim');
  });
});

group('PRINT · cleanup safety', () => {
  it('drops a stale sheet on navigation when afterprint never fires', () => {
    const { document, window } = boot();
    const button = openCourse(document, window, 'db');
    stubPrint(window);
    button.click();
    assert(document.getElementById('printSheet'), 'sheet should exist while printing');
    ev(window, 'goHome()');
    eq(document.getElementById('printSheet'), null, 'navigation must clear a stale print sheet');
    assert(!document.body.classList.contains('printing-course'), 'print-only body class must be cleared');
    eq(document.title, 'بنك الأسئلة التفاعلي — الفاينل', 'navigation restores the normal title');
  });
});

group('PRINT · browser chrome', () => {
  it('hides the browser-stamped page URL on Chromium and cleans the override', () => {
    const { document, window } = boot();
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    });
    const button = openCourse(document, window, 'db');
    stubPrint(window);

    button.click();

    assert(document.body.classList.contains('print-zero-margin'),
      'Chromium needs the zero page margin so its URL header/footer disappears');
    const pageStyle = document.getElementById('printPageStyle');
    assert(pageStyle, 'the zero-margin @page override was not injected');
    includes(pageStyle.textContent, '@page{size:A4;margin:0}', 'the override must zero the page margin');

    window.dispatchEvent(new window.Event('afterprint'));
    assert(!document.body.classList.contains('print-zero-margin'), 'the margin override class must be removed');
    eq(document.getElementById('printPageStyle'), null, 'the @page override must be removed after printing');
  });

  it('keeps normal page margins on engines that draw their own headers', () => {
    const { document, window } = boot();
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0',
    });
    const button = openCourse(document, window, 'db');
    stubPrint(window);
    button.click();
    assert(!document.body.classList.contains('print-zero-margin'),
      'Firefox must keep the normal @page margins');
    eq(document.getElementById('printPageStyle'), null, 'Firefox must not receive the Chromium override');
  });
});
