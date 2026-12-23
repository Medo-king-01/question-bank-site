/** Regression coverage for defects found in the full-site audit. */
import {
  group, it, assert, eq, includes, excludes,
  boot, ev, clickCourseSection, startQuizByClick, setMode, text, appHtml,
} from './harness.mjs';

function click(window, el){
  assert(el, 'element to click is missing');
  el.dispatchEvent(new window.MouseEvent('click', {bubbles:true, cancelable:true}));
}
function key(window, document, value, target = document.body){
  const event = new window.KeyboardEvent('keydown', {key:value, bubbles:true, cancelable:true});
  target.dispatchEvent(event);
  return event;
}
function rawStorage(booted){ return Object.fromEntries(booted.storage.entries()); }
function startSearchQuiz(window, document){
  ev(window, `openCourse('db')`);
  const input = document.querySelector('#courseSearch');
  input.value = 'ال';
  input.dispatchEvent(new window.Event('input', {bubbles:true}));
  click(window, document.querySelector('#practiseResults'));
}

group('AUDIT · filtered sessions and history integrity', () => {
  it('resumes a search quiz, keeps its history id, and returns to its origin course', () => {
    const first = boot();
    startSearchQuiz(first.window, first.document);
    eq(ev(first.window, 'state.course.id'), '__search');
    const originalId = ev(first.window, 'state.sessionId');
    assert(originalId, 'search quiz did not open a history session');

    const second = boot({storage:rawStorage(first)});
    includes(second.document.querySelector('.hm-resume-title').textContent, 'نتائج البحث');
    click(second.window, second.document.querySelector('#resumeBtn'));
    eq(ev(second.window, 'state.sessionId'), originalId, 'resume lost the history id');
    click(second.window, second.document.querySelector('.opt'));
    const rec = ev(second.window, 'loadHistory().sessions[0]');
    eq(rec.id, originalId);
    eq(rec.answered, 1, 'post-resume answer was not linked to the original session');
    click(second.window, second.document.querySelector('#finishBtn'));
    click(second.window, second.document.querySelector('#finishConfirmYes'));
    click(second.window, second.document.querySelector('#backCourse'));
    eq(ev(second.window, 'state.view'), 'course');
    eq(ev(second.window, 'state.course.id'), 'db', 'search result did not return to db');
    eq(JSON.parse(second.window.localStorage.getItem('qb.best') || '{}').__search, undefined,
      'a filtered quiz polluted the course best-score map');
  });

  it('quitting a search quiz closes its audit record and restores the course', () => {
    const {window, document} = boot();
    startSearchQuiz(window, document);
    click(window, document.querySelector('#quitBtn'));
    eq(ev(window, 'state.course.id'), 'db');
    eq(ev(window, 'loadHistory().sessions[0].finished'), false);
  });

  it('resumes weak/new quizzes and routes them back to the correct analytics tab', () => {
    for (const [id, tab] of [['__weak','weak'], ['__new','overview']]){
      const first = boot();
      ev(first.window, `
        state.course = {id:${JSON.stringify(id)}, title:${JSON.stringify(id)}, color:'var(--accent)', sections:[]};
        state.mode = 'study';
        startQuiz(Object.values(ITEMS).slice(0, 3));
      `);
      const second = boot({storage:rawStorage(first)});
      assert(second.document.querySelector('#resumeBtn'), `${id} session was rejected on home`);
      click(second.window, second.document.querySelector('#resumeBtn'));
      eq(ev(second.window, 'state.course.id'), id);
      click(second.window, second.document.querySelector('#finishBtn'));
      click(second.window, second.document.querySelector('#finishConfirmYes'));
      includes(second.document.querySelector('#backCourse').textContent, 'للتحليلات');
      click(second.window, second.document.querySelector('#backCourse'));
      eq(ev(second.window, 'state.view'), 'analytics');
      eq(ev(second.window, 'state.anTab'), tab);
      eq(JSON.parse(second.window.localStorage.getItem('qb.best') || '{}')[id], undefined);
    }
  });

  it('analytics practice launchers always use study mode even after an exam', () => {
    const {window, document} = boot();
    ev(window, `updateMastery(Object.values(ITEMS)[0], -1, Date.now()); state.mode='exam';`);
    click(window, document.querySelector('#anBtn'));
    click(window, document.querySelector('#anPracticeNew'));
    eq(ev(window, 'state.course.id'), '__new');
    eq(ev(window, 'state.mode'), 'study');
  });

  it('never reopens a finished session when leaving results, and closes quit/reset/drop paths', () => {
    const {window, document} = boot();
    clickCourseSection(document, window);
    startQuizByClick(document);
    click(window, document.querySelector('.opt'));
    click(window, document.querySelector('[data-reset="0"]'));
    eq(ev(window, 'loadHistory().sessions[0].answered'), 0, 'reset left stale live counters');
    click(window, document.querySelector('.opt'));
    click(window, document.querySelector('#finishBtn'));
    click(window, document.querySelector('#finishConfirmYes'));
    eq(ev(window, 'loadHistory().sessions[0].finished'), true);
    click(window, document.querySelector('#anBtn'));
    eq(ev(window, 'loadHistory().sessions[0].finished'), true, 'analytics reopened a result');

    const quitting = boot();
    clickCourseSection(quitting.document, quitting.window);
    startQuizByClick(quitting.document);
    click(quitting.window, quitting.document.querySelector('#quitBtn'));
    eq(ev(quitting.window, 'loadHistory().sessions[0].finished'), false, 'quit left an open record');

    const saved = boot({storage:rawStorage(quitting)});
    /* quitting keeps the session; start a fresh one that really can be discarded */
    clickCourseSection(saved.document, saved.window);
    startQuizByClick(saved.document);
    const reloaded = boot({storage:rawStorage(saved)});
    click(reloaded.window, reloaded.document.querySelector('#dropBtn'));
    eq(ev(reloaded.window, 'loadHistory().sessions.at(-1).finished'), false, 'drop did not close the record');
  });
});

group('AUDIT · scores, mastery, and damaged storage', () => {
  it('renders a legitimate 0% best score and counts only available real courses', () => {
    const {window, document} = boot({seed:{'qb.best':{
      db:0, prog:80, acct:95, __search:100, injected:'<img src=x onerror=window.__bad=1>',
    }}});
    includes(document.querySelector('[data-course="db"] .badge').textContent, '0%');
    eq(document.querySelector('.hm-progress'), null, 'the removed screenshot progress panel returned');
    eq(window.__bad, undefined);
    ev(window, `openCourse('db')`);
    includes(text(document), 'أفضل نتيجة سابقة: 0%');
    includes(document.querySelector('.setup .row').textContent, 'أفضل نتيجة: 0%');
  });

  it('shows shared and Commerce courses while keeping MIS courses out of that catalogue', () => {
    const {document} = boot({seed:{'qb.specialty':'commerce', 'qb.best':{db:90, prog:80}}});
    eq([...document.querySelectorAll('[data-course]')].map(card => card.dataset.course),
      ['macro', 'invest', 'gov', 'ins', 'acct', 'ethics']);
    eq(document.querySelector('[data-course="db"]'), null, 'MIS database course leaked into Commerce');
    eq(document.querySelector('[data-course="prog"]'), null, 'MIS programming course leaked into Commerce');
    eq(document.querySelector('#specialtySelect').value, 'commerce', 'header should reflect the selected specialty');
  });

  it('shows finite mastery-only analytics and upcoming legacy records keyed only by map id', () => {
    const {window, document} = boot();
    const item = ev(window, 'Object.values(ITEMS)[0]');
    window.localStorage.setItem('qb.mastery.v1', JSON.stringify({v:1, items:{
      [item.id]:{level:1, due:Date.now()+3*86400000},
      ghost:{level:5, due:0},
    }}));
    ev(window, `state.view='analytics'; render()`);
    excludes(appHtml(document), 'NaN');
    includes(document.querySelector('.an-page-desc').textContent, 'سؤال متتبَّع');
    eq(ev(window, 'masterySummary(Date.now()).tracked'), 1);
    click(window, document.querySelector('[data-antab="weak"]'));
    includes(text(document), item.courseTitle, 'upcoming legacy mastery item missing');
    excludes(appHtml(document), 'undefined');
  });

  it('upgrades incomplete old mastery counters without producing NaN/null', () => {
    const {window, document} = boot();
    const item = ev(window, 'Object.values(ITEMS)[0]');
    window.localStorage.setItem('qb.mastery.v1', JSON.stringify({items:{
      [item.id]:{level:1, due:0},   // no correct/wrong/streak counters
    }}));
    ev(window, 'renderHome()');
    click(window, document.querySelector('#reviewBtn'));
    const options = [...document.querySelectorAll('.opt')];
    click(window, options[item.ans]);
    const rec = JSON.parse(window.localStorage.getItem('qb.mastery.v1')).items[item.id];
    eq(rec.correct, 1);
    eq(rec.streak, 1);
    eq(rec.level, 2);
  });

  it('survives null and structurally corrupt preferences, history, mastery, and best scores', () => {
    const {window, document} = boot({seed:{
      'qb.examSettings':null,
      'qb.best':null,
      'qb.history.v1':{attempts:[null,{id:'bad',t:'yesterday',o:'total'}], sessions:[null,{start:'bad'}], streak:null},
      'qb.mastery.v1':{items:{broken:null}},
    }});
    assert(document.querySelector('[data-course="db"]'), 'home failed to boot');
    eq(ev(window, 'computeAnalytics().total'), 0);
    click(window, document.querySelector('#anBtn'));
    excludes(appHtml(document), 'NaN');
  });

  it('canonicalises resumed questions and discards out-of-range or prototype answers', () => {
    const first = boot();
    const item = ev(first.window, 'Object.values(ITEMS)[0]');
    const poisoned = {...item, q:'<img src=x onerror="window.__sessionXss=1">POISONED'};
    const answers = JSON.parse('{"0":999,"__proto__":{"polluted":true}}');
    const saved = {courseId:item.courseId, mode:'study', view:'quiz', quiz:[poisoned], answers, idx:'bad'};
    const {window, document} = boot({storage:{'qb.session':JSON.stringify(saved)}});
    click(window, document.querySelector('#resumeBtn'));
    eq(ev(window, 'state.quiz[0].q'), item.q, 'stored markup overrode canonical question data');
    eq(ev(window, 'Object.keys(state.answers).length'), 0);
    eq(window.__sessionXss, undefined);
    eq({}.polluted, undefined);
    assert(ev(window, 'state.sessionId'), 'legacy session was not re-linked to history');

    const unknown = boot({storage:{'qb.session':JSON.stringify({...saved, quiz:[{...poisoned,id:'removed-id'}]})}});
    eq(unknown.document.querySelector('#resumeBtn'), null, 'removed question produced a broken resume');
  });
});

group('AUDIT · exam batching and keyboard/focus behaviour', () => {
  it('submits a full exam with bounded storage writes and complete records', () => {
    const {window} = boot();
    ev(window, `openCourse('db'); state.mode='exam'; startQuiz()`);
    const total = ev(window, 'state.quiz.length');
    let writes = 0;
    const original = window.localStorage.setItem;
    Object.defineProperty(window.localStorage, 'setItem', {value:(k,v)=>{writes++;original(k,v);}});
    ev(window, 'state.quiz.forEach((q,i)=>state.answers[i]=q.ans); finish()');
    eq(ev(window, 'loadHistory().attempts.length'), total);
    eq(Object.keys(JSON.parse(window.localStorage.getItem('qb.mastery.v1')).items).length, total);
    eq(ev(window, 'loadHistory().sessions[0].pct'), 100);
    assert(writes <= 8, `exam submission performed ${writes} storage writes instead of a small batch`);
  });

  it('Enter activates the focused radio instead of revealing, and focus survives rerender', () => {
    const {window, document} = boot();
    clickCourseSection(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    const wrong = (q0.ans + 1) % q0.opts.length;   // wrong pick: focus stays (a right pick advances at once)
    const option = document.querySelector(`.opt[data-q="0"][data-o="${wrong}"]`);
    option.focus();
    const press = key(window, document, 'Enter', option);
    if (!press.defaultPrevented) option.click(); // native browser activation, absent in jsdom
    eq(ev(window, 'state.answers[0]'), wrong, 'Enter revealed or ignored the focused choice');
    eq(document.activeElement.dataset.o, String(wrong), 'focus was lost after answer feedback rendered');
  });

  it('supports roving Up/Down/Home/End radio keys and Arabic-Indic digits', () => {
    const {window, document} = boot();
    clickCourseSection(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    const wrong0 = (q0.ans + 1) % q0.opts.length;   // wrong pick keeps focus on the card
    const start0 = (wrong0 - 1 + q0.opts.length) % q0.opts.length;
    key(window, document, 'ArrowDown', document.querySelector(`.opt[data-q="0"][data-o="${start0}"]`));
    eq(ev(window, 'state.answers[0]'), wrong0);
    eq(document.activeElement.dataset.o, String(wrong0));
    key(window, document, 'End', document.querySelector('.opt[data-q="1"][data-o="0"]'));
    eq(ev(window, 'state.answers[1]'), ev(window, 'state.quiz[1].opts.length - 1'));
    key(window, document, '٢');
    eq(ev(window, 'state.answers[2]'), 1, 'Arabic-Indic shortcut did not answer');
  });

  it('keeps exam RTL arrows from scrolling and moves focus to the new question', () => {
    const {window, document} = boot();
    clickCourseSection(document, window);
    setMode(document, 'exam');
    startQuizByClick(document);
    const press = key(window, document, 'ArrowLeft');
    eq(press.defaultPrevented, true);
    eq(ev(window, 'state.idx'), 1);
    eq(document.activeElement.id, 'qh1');
  });

  it('uses keyboard-native mode buttons and restores focus after mode/search rerenders', () => {
    const {window, document} = boot();
    ev(window, `openCourse('db')`);
    const exam = document.querySelector('[data-mode="exam"]');
    eq(exam.tagName, 'BUTTON');
    exam.focus();click(window, exam);
    eq(document.activeElement.dataset.mode, 'exam');
    eq(document.activeElement.getAttribute('aria-pressed'), 'true');
    const input = document.querySelector('#courseSearch');
    input.value = 'جدول';input.dispatchEvent(new window.Event('input', {bubbles:true}));
    key(window, document, 'Escape', input);
    eq(document.activeElement.id, 'courseSearch');
    eq(ev(window, 'state.searchQuery'), '');
  });

  it('makes figure zoom a modal dialog with Escape, focus containment, and focus return', () => {
    const {window, document} = boot();
    ev(window, `openCourse('db'); startQuiz([Object.values(ITEMS).find(q=>q.fig)])`);
    const trigger = document.querySelector('.qfig-zoom');
    trigger.focus();click(window, trigger);
    const dialog = document.querySelector('.lightbox');
    eq(dialog.getAttribute('role'), 'dialog');
    eq(dialog.getAttribute('aria-modal'), 'true');
    eq(document.activeElement.className, 'lb-x');
    eq(document.body.classList.contains('lightbox-open'), true);
    eq(key(window, document, 'Tab', document.activeElement).defaultPrevented, true);
    key(window, document, 'Escape', document.activeElement);
    eq(document.querySelector('.lightbox'), null);
    eq(document.activeElement, trigger);
    eq(document.body.classList.contains('lightbox-open'), false);
  });

  it('implements keyboard tabs and does not show dead tabs on an empty dashboard', () => {
    const empty = boot();
    click(empty.window, empty.document.querySelector('#anBtn'));
    eq(empty.document.querySelectorAll('[role="tab"]').length, 0);

    const {window, document} = boot();
    ev(window, `recordHistoryAttempt(Object.values(ITEMS)[0], 0, null)`);
    click(window, document.querySelector('#anBtn'));
    const first = document.querySelector('[data-antab="overview"]');
    first.focus();key(window, document, 'ArrowLeft', first);
    eq(ev(window, 'state.anTab'), 'courses');
    eq(document.activeElement.dataset.antab, 'courses');
    key(window, document, 'End', document.activeElement);
    eq(ev(window, 'state.anTab'), 'sessions');
    key(window, document, 'Home', document.activeElement);
    eq(ev(window, 'state.anTab'), 'overview');
  });
});
