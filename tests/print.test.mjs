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
    assert(document.body.classList.contains('printing-course'), 'print-only body class missing');
    includes(document.title, 'أسئلة للطباعة', 'the PDF file name source should carry the course title');

    window.dispatchEvent(new window.Event('afterprint'));

    eq(document.getElementById('printSheet'), null, 'the sheet must be removed after printing');
    assert(!document.body.classList.contains('printing-course'), 'print-only body class left behind');
    eq(document.title, 'بنك الأسئلة التفاعلي — الفاينل', 'document title must be restored');
  });

  it('escapes stems, keeps figures, and gives every option a paper checkbox', () => {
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
    eq(sheet.querySelectorAll('.prt-fig img').length, figures, 'question figures must be printed');
    sheet.querySelectorAll('.prt-fig img').forEach((img) => {
      assert(/^data:image\//.test(img.getAttribute('src')), 'printed figures must be embedded');
    });
    eq(sheet.querySelectorAll('img[src="x"]').length, 0, 'markup inside a question survived escaping');
    includes(sheet.textContent, '<img src=x', 'the escaped stem must print verbatim');
  });
});
