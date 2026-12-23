/**
 * Data-level tests: the shipped index.html must contain a coherent question
 * bank, and the escaping choke point must actually neutralise markup.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { group, it, assert, eq, includes, ROOT, boot, ev, excludes, appHtml } from './harness.mjs';

const data = JSON.parse(readFileSync(join(ROOT, 'src/data.json'), 'utf8'));

function eachQuestion(fn) {
  data.forEach((c) => c.sections.forEach((s) => s.questions.forEach((q) => fn(q, s, c))));
}

group('DATA · question bank', () => {
  it('has the 8 expected courses', () => {
    eq(data.length, 8, 'course count');
    const ids = data.map((c) => c.id);
    eq(ids, ['ethics', 'invest', 'acct', 'prog', 'macro', 'gov', 'ins', 'db'], 'course ids/order');
    eq(data.find((c) => c.id === 'gov').title, 'اقتصاديات الخدمات العامة', 'government-services course display title');
  });

  it('imports all eight question banks, including the complete macroeconomics batch', () => {
    const db = data.find((c) => c.id === 'db');
    const prog = data.find((c) => c.id === 'prog');
    const gov = data.find((c) => c.id === 'gov');
    const invest = data.find((c) => c.id === 'invest');
    const ins = data.find((c) => c.id === 'ins');
    const ethics = data.find((c) => c.id === 'ethics');
    const acct = data.find((c) => c.id === 'acct');
    const macro = data.find((c) => c.id === 'macro');
    const sections = data.reduce((n, c) => n + c.sections.length, 0);
    let total = 0;
    eachQuestion(() => total++);
    eq(total, 1493, 'imported question count');
    eq(sections, 117, 'lecture/type sections');
    eq(macro.sections.length, 19, 'macroeconomics topic sections');
    eq(macro.sections.filter((s) => s.type === 'mcq').reduce((n, s) => n + s.questions.length, 0), 87, 'macroeconomics multiple-choice count');
    eq(macro.sections.filter((s) => s.type === 'tf').reduce((n, s) => n + s.questions.length, 0), 69, 'macroeconomics true/false count');
    const macroTf24 = macro.sections.filter((s) => s.type === 'tf').flatMap((s) => s.questions).find((q) => q.id.endsWith('-024'));
    eq(macroTf24.ans, true, 'macroeconomics T/F 24 follows the checked answer key on PDF page 23');
    includes(macroTf24.note, 'صفحة 19');
    eq(db.sections.reduce((n, s) => n + (s.type === 'mcq' ? s.questions.length : 0), 0), 127, 'database multiple-choice count');
    eq(db.sections.reduce((n, s) => n + (s.type === 'tf' ? s.questions.length : 0), 0), 61, 'database true/false count');
    eq(prog.sections.reduce((n, s) => n + (s.type === 'mcq' ? s.questions.length : 0), 0), 157, 'programming multiple-choice count');
    eq(prog.sections.reduce((n, s) => n + (s.type === 'tf' ? s.questions.length : 0), 0), 62, 'programming true/false count');
    eq(gov.sections.reduce((n, s) => n + (s.type === 'mcq' ? s.questions.length : 0), 0), 60, 'public-economics multiple-choice count');
    eq(gov.sections.reduce((n, s) => n + (s.type === 'tf' ? s.questions.length : 0), 0), 60, 'public-economics true/false count');
    eq(invest.sections.length, 12, 'investment sections');
    eq(invest.sections.reduce((n, s) => n + (s.type === 'mcq' ? s.questions.length : 0), 0), 104, 'investment multiple-choice count');
    eq(invest.sections.reduce((n, s) => n + (s.type === 'tf' ? s.questions.length : 0), 0), 167, 'investment true/false count');
    const investQuestions = invest.sections.flatMap((s) => s.questions);
    assert(investQuestions.every((q) => !/\[\s*\d+\s*\]\s*$/.test(q.q)), 'point-allocation labels should not appear at question ends');
    assert(investQuestions.every((q) => (q.options || []).every((o) => !/\[\s*\d+\s*\]\s*$/.test(o))), 'point-allocation labels should not appear in options');
    assert(investQuestions.every((q) => (q.options || []).every((o) => !/[ء-ي][ًٌٍَُِّْ]*\s+[اة][ًٌٍَُِّْ]*$/.test(o))), 'final alef should remain attached to its word in options');
    const generatedOptions = investQuestions.find((q) => q.id === 'invest-invest-t3-mcq-058');
    eq(generatedOptions.options.length, 4, 'investment question 58 includes options');
    includes(generatedOptions.note, 'الخيارات الخاطئة مقترحة وليست واردة في PDF');
    eq(ins.sections.length, 19, 'insurance sections across its separate MCQ and true/false groups');
    eq(ins.sections.filter((s) => s.type === 'mcq').map((s) => s.questions.length), [20,11,17,26,16,22,19,8,7], 'insurance MCQ group sizes');
    eq(ins.sections.filter((s) => s.type === 'tf').map((s) => s.questions.length), [21,28,17,15,22,11,4,13,9,6], 'insurance true/false group sizes');
    eq(ins.sections.reduce((n, s) => n + s.questions.length, 0), 292, 'insurance total');
    eq(ethics.sections.length, 5, 'ethics MCQ topics and true/false section');
    eq(ethics.sections.reduce((n, s) => n + (s.type === 'mcq' ? s.questions.length : 0), 0), 56, 'ethics multiple-choice count');
    eq(ethics.sections.reduce((n, s) => n + (s.type === 'tf' ? s.questions.length : 0), 0), 52, 'ethics true/false count');
    eq(acct.sections.length, 16, 'intermediate accounting topic sections');
    eq(acct.sections.filter((s) => s.type === 'mcq').map((s) => s.questions.length), [9,8,10,8,4,9,15,6,5], 'accounting MCQ group sizes');
    eq(acct.sections.filter((s) => s.type === 'tf').map((s) => s.questions.length), [13,14,10,11,7,5,5], 'accounting true/false group sizes');
    eq(acct.sections.reduce((n, s) => n + s.questions.length, 0), 139, 'accounting total');
    const acctQuestions = acct.sections.flatMap((s) => s.questions);
    eq(acctQuestions.filter((q) => q.note?.includes('التصحيح:')).length, 33, 'accounting true/false corrections retained');
    includes(acctQuestions.find((q) => q.id === 'acct-acct-t9-mcq-070').note, 'لم تُظلَّل إجابته في ملف الأصل');
    const ethicsTf = ethics.sections.find((s) => s.type === 'tf').questions;
    includes(ethicsTf[0].note, 'التصحيح:');
    includes(ethicsTf[46].note, 'معلَّمة في الأصل بـ(خطأ)');
    assert(data.every((c) => c.sections.length > 0), 'all eight courses should have imported question banks');
    const dbFigures = db.sections.flatMap((s) => s.questions).filter((q) => q.fig);
    eq(dbFigures.length, 11, 'questions paired with database schema image');
    assert(dbFigures.every((q) => q.fig === 'db1'), 'database questions use the schema image');
    const progFigures = prog.sections.flatMap((s) => s.questions).filter((q) => q.fig);
    eq(progFigures.length, 27, 'questions paired with programming flowcharts');
    eq([...new Set(progFigures.map((q) => q.fig))].sort(), ['1', '2', '3'], 'programming questions use three distinct flowcharts');
  });

  it('opens the programming course with all questions and no section picker', () => {
    const { window, document } = boot();
    ev(window, "openCourse('prog')");
    eq(document.querySelector('#secSeg'), null, 'section picker should be removed');
    includes(document.querySelector('#startBtn').textContent, '219 سؤال', 'all programming questions should be available');
  });

  it('opens the newly completed macroeconomics course with all 156 questions', () => {
    const { window, document } = boot();
    ev(window, "openCourse('macro')");
    eq(document.querySelector('#secSeg'), null, 'macroeconomics section picker should be removed');
    includes(document.querySelector('#startBtn').textContent, '156 سؤال', 'all macroeconomics questions should be available');
  });

  it('renders each programming flowchart beside its matching question', () => {
    const { window, document } = boot();
    const refs = [
      ['prog-prog-lec4-mcq-051', '1'],
      ['prog-prog-lec4-mcq-058', '2'],
      ['prog-prog-lec4-mcq-064', '3'],
    ];
    for (const [id, key] of refs) {
      ev(window, `
        const course = DATA.find((c) => c.id === 'prog');
        const question = course.sections.flatMap((s) => s.items).find((q) => q.id === ${JSON.stringify(id)});
        state.course = course;
        state.quiz = [question];
        state.answers = {};
        state.mode = 'study';
        state.view = 'quiz';
        render();
      `);
      const image = document.querySelector('.qfig img');
      assert(image, `figure ${key} is missing from question ${id}`);
      eq(image.dataset.zoom, key, `question ${id} has the wrong figure`);
      assert(/^data:image\/(png|webp);base64,/.test(image.getAttribute('src')), 'flowchart was not embedded for offline use');
    }
  });

  it('renders the schema image beside a question that references figure 1', () => {
    const { window, document } = boot();
    ev(window, `
      const course = DATA.find((c) => c.id === 'db');
      const question = course.sections.flatMap((s) => s.items).find((q) => q.id === 'db-db-lec4-mcq-062');
      state.course = course;
      state.quiz = [question];
      state.answers = {};
      state.mode = 'study';
      state.view = 'quiz';
      render();
    `);
    const image = document.querySelector('.qfig img');
    assert(image, 'the referenced figure is missing from the question');
    eq(image.dataset.zoom, 'db1', 'wrong figure linked to the question');
    assert(/^data:image\/(png|webp);base64,/.test(image.getAttribute('src')), 'figure was not embedded for offline use');
  });

  it('every question id is present and globally unique', () => {
    const ids = new Set();
    const dupes = [];
    eachQuestion((q) => {
      assert(typeof q.id === 'string' && q.id.length > 0, `missing id: ${q.q?.slice(0, 40)}`);
      if (ids.has(q.id)) dupes.push(q.id);
      ids.add(q.id);
    });
    eq(dupes, [], 'duplicate ids');
    eq(ids.size, 1493, 'all imported question ids should be unique');
  });

  it('every mcq answer points at a real option', () => {
    eachQuestion((q, s) => {
      if (s.type !== 'mcq') return;
      assert(Array.isArray(q.options) && q.options.length >= 2, `few options: ${q.id}`);
      assert(Number.isInteger(q.ans), `mcq ans not integer: ${q.id}`);
      assert(q.ans >= 0 && q.ans < q.options.length, `ans out of range: ${q.id}`);
      assert(q.options.every((o) => o.trim().length > 0), `empty option: ${q.id}`);
    });
  });

  it('every tf answer is a real boolean and carries no options', () => {
    eachQuestion((q, s) => {
      if (s.type !== 'tf') return;
      assert(typeof q.ans === 'boolean', `tf ans not boolean: ${q.id}`);
      assert(!q.options || q.options.length === 0, `tf question carries options: ${q.id}`);
    });
  });

  it('no question text contains HTML markup', () => {
    const offenders = [];
    eachQuestion((q) => {
      const texts = [q.q, ...(q.options || []), q.note || ''];
      texts.forEach((t) => {
        if (t && /<\s*\/?\s*[a-zA-Z][a-zA-Z0-9]*\b[^<>]*>/.test(t)) offenders.push([q.id, t.slice(0, 50)]);
      });
    });
    eq(offenders, [], 'markup found in question text');
  });
});

group('SECURITY · escaping', () => {
  it('the built site defines a single esc() choke point', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    assert(/function esc\(/.test(html), 'esc() is missing from index.html');
  });

  it('a question containing markup renders as text, not as HTML', () => {
    // Patch a live question with a hostile stem, then route it through the real
    // result screen (which prints q.q, q.opts and q.note through esc()).
    const { window, document } = boot();
    const poison = '<img src=x onerror="window.__pwned=1">سؤال';
    ev(window, `
      const course = DATA.find((c) => c.id === 'db');
      const victim = course.sections[0].items[0];
      victim.q = ${JSON.stringify(poison)};
      victim.note = '<script>window.__pwned2=1<\/script>شرح';
      state.course = course;
      state.quiz = [victim];
      state.answers = {0: (victim.ans + 1) % victim.opts.length};
      state.mode = 'study';
      state.view = 'result';
      render();
    `);
    // The result screen renders wrong answers only, so this poisoned question
    // must show up there -- otherwise the assertion below proves nothing.
    const html = document.querySelector('#app').innerHTML;
    assert(html.includes('سؤال'), 'poisoned question never rendered; test is vacuous');
    excludes(html, '<img src=x', 'raw markup leaked into the DOM');
    assert(/&lt;img/.test(html), 'markup was not escaped');
    assert(!/<script/i.test(html), 'script tag survived');
    eq(window.__pwned, undefined, 'injected handler executed');
    eq(window.__pwned2, undefined, 'injected script executed');
  });

  it('escapes the stem, options and note on the quiz screen', () => {
    // qCard() is the main rendering path: exercise it directly with hostile
    // text in every field it interpolates.
    const { window, document } = boot();
    ev(window, `
      const course = DATA.find((c) => c.id === 'db');
      const victim = course.sections[0].items[0];
      victim.q = '<img src=y onerror="window.__pwned3=1">سؤال';
      victim.opts = victim.opts.map(o => '<b>' + o + '</b>');
      victim.note = '<iframe src="javascript:1"></iframe>شرح';
      state.course = course;
      state.quiz = [victim];
      state.answers = {0: victim.ans};
      state.mode = 'study';
      state.view = 'quiz';
      render();
    `);
    const html = document.querySelector('#app').innerHTML;
    assert(html.includes('سؤال') && html.includes('شرح'), 'quiz screen did not render the question');
    excludes(html, '<img src=y', 'stem markup leaked');
    excludes(html, '<b>', 'option markup leaked');
    excludes(html, '<iframe', 'note markup leaked');
    assert(/&lt;img/.test(html), 'stem was not escaped');
    eq(window.__pwned3, undefined, 'injected handler executed');
  });

  it('escapes course and section titles on the course screen', () => {
    const { window, document } = boot();
    ev(window, `
      const course = DATA.find((c) => c.id === 'db');
      course.title = '<b>عنوان خبيث</b>';
      course.sections[0].title = '<i>قسم خبيث</i>';
      openCourse(course.id);
    `);
    const html = appHtml(document);
    excludes(html, '<b>عنوان خبيث', 'course title not escaped');
    excludes(html, '<i>قسم خبيث', 'section title not escaped');
    assert(/&lt;b&gt;/.test(html), 'course title markup missing from DOM');
  });

  it('escapes the five dangerous characters', () => {
    const { window } = boot();
    const got = ev(window, `esc('&<>"\\'')`);
    eq(got, '&amp;&lt;&gt;&quot;&#39;', 'esc() output');
  });

  it('esc() passes null/undefined through as empty string', () => {
    const { window } = boot();
    eq(ev(window, `esc(null)`), '', 'esc(null)');
    eq(ev(window, `esc(undefined)`), '', 'esc(undefined)');
    eq(ev(window, `esc(0)`), '0', 'esc(0)');
  });
});
