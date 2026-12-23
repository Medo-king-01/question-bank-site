/**
 * Behavioural tests for the study/exam loop, timer, session persistence and
 * the review (mistake) log -- driven through the real UI in jsdom.
 */
import {
  group, it, assert, eq, includes, excludes,
  boot, ev, clickCourse, clickOption, optionButtons, appHtml, text,
  setMode, startQuizByClick,
} from './harness.mjs';

const SKEY = 'qb.session';
const RKEY = 'qb.review.v1';   // legacy
const MKEY = 'qb.mastery.v1';  // mastery model

/* Put the site on a course setup screen with a single section selected. */
function openCourseReady(doc, win, courseId = 'db') {
  clickCourse(doc, courseId);
  assert(doc.querySelector('#startBtn'), 'start button missing on course screen');
}

function selectOnlySection(doc, win, keepIndex = 0) {
  const chips = [...doc.querySelectorAll('#secSeg button')].filter((b) => b.dataset.id);
  chips.forEach((chip, i) => {
    const on = chip.classList.contains('sel');
    if ((i === keepIndex && !on) || (i !== keepIndex && on)) {
      chip.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    }
  });
}

group('STUDY MODE · instant feedback', () => {
  it('shows the course setup without a section picker', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    includes(text(document), 'جهّز جلستك', 'setup heading');
    eq(document.querySelector('#secSeg'), null, 'section picker should be removed');
    includes(document.querySelector('#startBtn').textContent, '188 سؤال', 'all course questions should be included');
  });

  it('marks the correct answer green and the wrong pick red', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    const wrongPick = (q0.ans + 1) % q0.opts.length;
    clickOption(document, 0, wrongPick);
    const buttons = [...document.querySelectorAll('.opt')].filter((b) => b.dataset.q === '0');
    assert(buttons[q0.ans].classList.contains('correct'), 'correct option not marked');
    assert(buttons[wrongPick].classList.contains('wrong'), 'wrong option not marked');
    includes(appHtml(document), 'إجابة غير صحيحة', 'feedback text');
  });

  it('locks the question after a study-mode answer', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    clickOption(document, 0, 0);
    clickOption(document, 0, 1); // second click must be ignored
    const answered = ev(window, 'state.answers[0]');
    eq(answered, 0, 'answer changed after being locked');
  });

  it('refreshes only the answered card in study mode (F13)', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const selfBefore = document.getElementById('q0');
    const otherBefore = document.getElementById('q1');
    assert(selfBefore && otherBefore, 'expected at least two question cards');
    clickOption(document, 0, 0);
    assert(document.getElementById('q1') === otherBefore,
      'an unrelated card was rebuilt — study mode should refresh one card only');
    assert(document.getElementById('q0') !== selfBefore,
      'the answered card itself was not refreshed');
    assert(document.getElementById('q0').textContent.includes('إجابة'),
      'feedback missing after the partial refresh');
  });

  it('floating study buttons jump to the next unanswered question and to the top', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    clickOption(document, 0, 0);
    const nextBtn = document.getElementById('jumpNextBtn');
    assert(nextBtn, 'next-unanswered button missing in study mode');
    nextBtn.click();
    eq(document.activeElement && document.activeElement.id, 'qh1',
      'focus did not land on the first unanswered question');
    let topArg = null;
    const originalScrollTo = window.scrollTo;
    window.scrollTo = (arg) => { topArg = arg; };
    try { document.getElementById('jumpTopBtn').click(); }
    finally { window.scrollTo = originalScrollTo; }
    assert(topArg && topArg.top === 0, 'top button did not request scroll to top');
  });

  it('prev/next dock buttons scroll between questions in sequence', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const prev = document.getElementById('studyPrevBtn');
    const next = document.getElementById('studyNextBtn');
    assert(prev && next, 'study prev/next buttons missing');
    eq(prev.disabled, true, 'prev should start disabled on the first question');
    next.click();
    eq(document.activeElement && document.activeElement.id, 'qh1', 'next did not move to question 2');
    assert(document.getElementById('q1').classList.contains('q-current'), 'current card not highlighted after next');
    assert(!document.getElementById('q0').classList.contains('q-current'), 'previous card still highlighted');
    next.click();
    eq(document.activeElement && document.activeElement.id, 'qh2', 'next did not move to question 3');
    prev.click();
    eq(document.activeElement && document.activeElement.id, 'qh1', 'prev did not move back to question 2');
  });

  it('dock progress strip tracks the answered percentage', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const fill = document.getElementById('studyNavProgressFill');
    assert(fill, 'dock progress fill missing');
    eq(fill.style.width, '0%', 'progress should start at 0%');
    clickOption(document, 0, 1);
    const total = ev(window, 'state.quiz.length');
    eq(fill.style.width, Math.round(100 / total) + '%', 'progress did not move after answering');
  });

  it('question-number box jumps straight to the typed question (incl. Arabic-Indic digits)', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const input = document.getElementById('studyJumpInput');
    const form = document.getElementById('studyJumpForm');
    assert(input && form, 'question-number box missing');
    const jump = (value) => {
      input.value = value;
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    };
    jump('5');
    eq(document.activeElement && document.activeElement.id, 'qh4', 'did not jump to question 5');
    jump('٣');
    eq(document.activeElement && document.activeElement.id, 'qh2', 'Arabic-Indic digit did not jump to question 3');
    const before = document.activeElement;
    jump('9999');
    eq(input.getAttribute('aria-invalid'), 'true', 'out-of-range number not marked invalid');
    includes(document.getElementById('studyJumpMsg').textContent, 'من 1 إلى', 'invalid-range announcement');
    eq(document.activeElement, before, 'invalid jump moved focus');
  });

  it('advances after a one-second pause when the answer is correct', async () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    ev(window, 'setStudyCorrectAdvanceMs(60)');
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    clickOption(document, 0, q0.ans);
    const focused = document.activeElement;
    assert(focused && focused.dataset && focused.dataset.q === '0',
      'correct answer advanced instantly instead of pausing one second');
    await new Promise(resolve => setTimeout(resolve, 220));
    eq(document.activeElement && document.activeElement.id, 'qh1',
      'correct answer did not advance after its one-second pause');
  });

  it('waits a few seconds before advancing when the answer is wrong', async () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    ev(window, 'setStudyAutoAdvanceMs(60)');
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    clickOption(document, 0, (q0.ans + 1) % q0.opts.length);
    const focused = document.activeElement;
    assert(focused && focused.dataset && focused.dataset.q === '0',
      'focus left the answered question immediately instead of letting the eye check the feedback');
    await new Promise(resolve => setTimeout(resolve, 220));
    eq(document.activeElement && document.activeElement.id, 'qh1',
      'did not auto-advance to the next question after the pause');
  });

  it('manual navigation cancels the pending auto-advance', async () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    ev(window, 'setStudyAutoAdvanceMs(60)');
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    clickOption(document, 0, (q0.ans + 1) % q0.opts.length);   // wrong: a pause is pending
    const next = document.getElementById('studyNextBtn');
    next.click();
    next.click();   // user takes control and lands on question 3
    eq(document.activeElement && document.activeElement.id, 'qh2', 'manual next did not land on question 3');
    await new Promise(resolve => setTimeout(resolve, 220));
    eq(document.activeElement && document.activeElement.id, 'qh2',
      'cancelled auto-advance still fired and yanked focus back');
  });

  it('asks to confirm when finishing with unanswered questions, and lets the student stay', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    clickOption(document, 0, 0);
    document.getElementById('finishBtn').click();
    const box = document.querySelector('.finish-confirm');
    assert(box, 'finish-confirm dialog missing');
    includes(box.textContent, 'بدون إجابة', 'dialog should state the unanswered count');
    eq(ev(window, 'state.view'), 'quiz', 'quiz finished without confirmation');
    document.getElementById('finishConfirmNo').click();
    eq(document.querySelector('.finish-confirm'), null, 'dialog did not close on cancel');
    eq(ev(window, 'state.view'), 'quiz', 'cancel left the quiz');
    document.getElementById('finishBtn').click();
    document.getElementById('finishConfirmYes').click();
    eq(ev(window, 'state.view'), 'result', 'confirmed finish did not reach the result');
  });

  it('finishes directly without asking when everything is answered', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    ev(window, 'state.quiz.forEach((q, i) => { state.answers[i] = q.ans; })');
    document.getElementById('finishBtn').click();
    eq(document.querySelector('.finish-confirm'), null, 'dialog shown despite all answered');
    eq(ev(window, 'state.view'), 'result', 'did not finish directly');
  });

  it('exam timer expiry closes the finish dialog instead of leaving it orphaned', () => {
    const { document, window } = boot({ seed: { 'qb.examSettings': { count: 'all', timerEnabled: true, timerMinutes: 30 } } });
    openCourseReady(document, window);
    setMode(document, 'exam');
    startQuizByClick(document);
    document.querySelector('#finishBtn').click();
    assert(document.querySelector('.finish-confirm'), 'dialog did not open');
    ev(window, 'state.deadline = Date.now() - 1000; startExamTimer();');
    eq(ev(window, 'state.view'), 'result', 'timer expiry did not finish');
    eq(document.querySelector('.finish-confirm'), null, 'dialog orphaned over the result');
  });

  it('keyboard answers are ignored while the finish dialog is open', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    document.querySelector('#finishBtn').click();
    assert(document.querySelector('.finish-confirm'), 'dialog did not open');
    document.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: '1', bubbles: true, cancelable: true }));
    eq(ev(window, 'state.answers[0]'), undefined, 'digit answered behind the dialog');
  });

  it('honours turning the auto-advance off in setup', async () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    const chk = document.getElementById('studyAutoChk');
    assert(chk && chk.checked, 'auto-advance toggle missing or off by default');
    assert(document.getElementById('studySettings').style.display !== 'none',
      'study settings panel should be visible in study setup');
    chk.checked = false;
    chk.dispatchEvent(new window.Event('change', { bubbles: true }));
    eq(ev(window, 'state.studyAutoAdvance'), false, 'toggle did not update state');
    ev(window, 'setStudyAutoAdvanceMs(60)');
    startQuizByClick(document);
    clickOption(document, 0, 0);
    await new Promise(resolve => setTimeout(resolve, 220));
    const focused = document.activeElement;
    assert(focused && focused.dataset && focused.dataset.q === '0',
      'auto-advanced even though the user turned it off');
  });

  it('question font-size buttons step, persist, and disable at the bounds', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const minus = document.getElementById('fontMinusBtn');
    const plus = document.getElementById('fontPlusBtn');
    assert(minus && plus, 'font-size buttons missing in quiz bar');
    const scale = () => document.documentElement.style.getPropertyValue('--qscale');
    eq(scale(), '1', 'default text scale should be 1');
    plus.click();
    eq(scale(), '1.15', 'plus did not step the scale up');
    eq(JSON.parse(window.localStorage.getItem('qb.textScale')), 1.15, 'scale not persisted');
    plus.click();
    eq(scale(), '1.3', 'plus did not reach the largest step');
    eq(plus.disabled, true, 'plus should disable at the largest step');
    minus.click();
    eq(scale(), '1.15', 'minus did not step back down');
  });

  it('starts at the persisted largest text scale with plus disabled', () => {
    const { document, window } = boot({ seed: { 'qb.textScale': 1.3 } });
    openCourseReady(document, window);
    startQuizByClick(document);
    eq(document.documentElement.style.getPropertyValue('--qscale'), '1.3', 'seeded scale not applied');
    eq(document.getElementById('fontPlusBtn').disabled, true, 'plus enabled at the largest step');
  });

  it('increments the wrong counter in the top bar', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    clickOption(document, 0, (q0.ans + 1) % q0.opts.length);
    includes(text(document), '✕ 1', 'wrong counter');
  });

  it('"إظهار الإجابة" reveals the answer and records a miss', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const reveal = document.querySelector('[data-reveal="0"]');
    assert(reveal, 'reveal button missing');
    reveal.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    includes(appHtml(document), 'الإجابة الصحيحة', 'revealed answer text');
    const q0 = ev(window, 'state.quiz[0]');
    const items = JSON.parse(window.localStorage.getItem(MKEY) || '{}').items || {};
    assert(items[q0.id], 'reveal should put the question in the mastery queue');
    eq(items[q0.id].level, 0, 'revealed question should not be promoted');
  });
});

group('EXAM MODE · answers hidden until the end', () => {
  it('renders one question at a time', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    setMode(document, 'exam');
    startQuizByClick(document);
    eq(document.querySelectorAll('.opt').length <= 6, true, 'more than one question rendered');
    assert(document.querySelector('.jump'), 'question navigator missing');
  });

  it('does not reveal correctness while answering', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    setMode(document, 'exam');
    startQuizByClick(document);
    clickOption(document, 0, 1);
    const opts = optionButtons(document);
    assert(opts.every((b) => !b.classList.contains('correct')), 'exam leaked a correct mark');
    excludes(appHtml(document), 'إجابة صحيحة', 'exam leaked feedback text');
  });

  it('does not write to the mistake log until submission', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    setMode(document, 'exam');
    startQuizByClick(document);
    clickOption(document, 0, 1);
    eq(JSON.parse(window.localStorage.getItem(RKEY) || '{}'), {}, 'exam wrote to review log early');
  });

  it('records every question once when submitted', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    selectOnlySection(document, window, 0);
    setMode(document, 'exam');
    startQuizByClick(document);
    const total = ev(window, 'state.quiz.length');
    for (let i = 0; i < total; i++) {
      ev(window, `state.idx=${i}; state.answers[${i}]=0; renderQuiz();`);
    }
    ev(window, 'finish()');
    const items = JSON.parse(window.localStorage.getItem(MKEY) || '{}').items || {};
    assert(Object.keys(items).length > 0, 'submission recorded nothing');
    assert(Object.keys(items).length <= total, 'recorded more questions than asked');
  });

  it('shows a percentage score on the result screen', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    selectOnlySection(document, window, 0);
    setMode(document, 'exam');
    startQuizByClick(document);
    const total = ev(window, 'state.quiz.length');
    for (let i = 0; i < total; i++) ev(window, `state.answers[${i}] = state.quiz[${i}].ans;`);
    ev(window, 'finish()');
    includes(text(document), '100%', 'perfect score');
    includes(text(document), 'صحيحة', 'score breakdown');
  });

  it('pairs the final encouragement message with the matching character pose at every score band', () => {
    const bands = [
      [90, 'ممتاز جدًا! جاهز للفاينل', 'src/mascot/encouragement-1.webp'],
      [75, 'نتيجة قوية، كمّل مراجعة الأخطاء', 'src/mascot/encouragement-2.webp'],
      [50, 'أساس جيد — راجع الأسئلة التي أخطأت فيها.', 'src/mascot/encouragement-3.webp'],
      [49, 'محاولة أولى، ركّز على المراجعة ثم أعد المحاولة.', 'src/mascot/encouragement-4.webp'],
    ];
    for (const [correct, message, image] of bands) {
      const { document, window } = boot();
      openCourseReady(document, window);
      startQuizByClick(document);
      ev(window, `state.quiz = Array.from({length:100}, (_,i)=>({...state.quiz[0], id:'mascot-'+i, opts:['أ','ب'], ans:0})); state.answers={}; for(let i=0;i<${correct};i++)state.answers[i]=0; for(let i=${correct};i<100;i++)state.answers[i]=1; finish();`);
      includes(text(document), message, `encouragement for ${correct}%`);
      eq(document.querySelector('.result-mascot')?.getAttribute('src'), image, `character pose for ${correct}%`);
    }
  });

  it('does not overwrite a stored best score with a worse one', () => {
    const { document, window } = boot({ seed: { 'qb.best': { db: 95 } } });
    openCourseReady(document, window);
    selectOnlySection(document, window, 0);
    setMode(document, 'exam');
    startQuizByClick(document);
    ev(window, 'finish()'); // nothing answered -> 0%
    const best = JSON.parse(window.localStorage.getItem('qb.best'));
    eq(best.db, 95, 'worse score overwrote the best score');
  });

  it('study dock and auto-advance do not leak into exam mode', async () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    ev(window, 'setStudyAutoAdvanceMs(60)');
    setMode(document, 'exam');
    assert(document.getElementById('studySettings').style.display === 'none',
      'study auto-advance panel visible in exam setup');
    startQuizByClick(document);
    eq(document.querySelector('.quiz-jump'), null, 'study navigation dock rendered in exam mode');
    eq(document.getElementById('studyJumpInput'), null, 'question-number box rendered in exam mode');
    clickOption(document, 0, 0);
    await new Promise(resolve => setTimeout(resolve, 220));
    eq(ev(window, 'state.idx'), 0, 'exam auto-advanced after answering');
  });
});

group('SESSION · persistence and resume', () => {
  it('writes a resumable session while a quiz is open', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    clickOption(document, 0, 0);
    const sess = JSON.parse(window.localStorage.getItem(SKEY));
    assert(sess, 'no session saved');
    eq(sess.courseId, 'db', 'session course');
    eq(sess.answers['0'], 0, 'session answer');
    assert(Array.isArray(sess.quiz) && sess.quiz.length > 0, 'session has no questions');
  });

  it('offers to resume after a reload and restores answers', () => {
    const first = boot();
    openCourseReady(first.document, first.window);
    startQuizByClick(first.document);
    clickOption(first.document, 0, 2);
    const saved = first.window.localStorage.getItem(SKEY);

    const second = boot({ storage: { [SKEY]: saved } });
    const resume = second.document.querySelector('#resumeBtn');
    assert(resume, 'resume button not offered');
    resume.dispatchEvent(new second.window.MouseEvent('click', { bubbles: true }));
    eq(ev(second.window, 'state.view'), 'quiz', 'not back in the quiz');
    eq(ev(second.window, 'state.answers[0]'), 2, 'answer not restored');
  });

  it('clears the session when the user drops it', () => {
    // Simulate an interrupted session (tab closed mid-quiz) rather than using
    // goHome(), which intentionally abandons the session itself.
    const first = boot();
    openCourseReady(first.document, first.window);
    startQuizByClick(first.document);
    clickOption(first.document, 0, 1);
    const saved = first.window.localStorage.getItem(SKEY);

    const { document, window } = boot({ storage: { [SKEY]: saved } });
    const drop = document.querySelector('#dropBtn');
    assert(drop, 'drop button missing');
    drop.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    eq(window.localStorage.getItem(SKEY), null, 'session not removed');
    eq(Boolean(document.querySelector('#resumeBtn')), false, 'resume still offered');
  });

  it('going home from a quiz keeps the saved session for later resume', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    ev(window, 'goHome()');
    assert(window.localStorage.getItem(SKEY), 'session was dropped on exit');
    assert(document.querySelector('#resumeBtn'), 'resume no longer offered on home');
  });

  it('keeps a separate resumable session for each course', () => {
    const first = boot();
    openCourseReady(first.document, first.window, 'db');
    startQuizByClick(first.document);
    clickOption(first.document, 0, 1);
    ev(first.window, "openCourse('acct')");   // leave db mid-quiz: its session must survive
    startQuizByClick(first.document);
    clickOption(first.document, 0, 1);
    first.window.dispatchEvent(new first.window.Event('pagehide'));   // simulate tab close: flushes pending map writes
    const second = boot({ storage: Object.fromEntries(first.storage.entries()) });
    const btns = [...second.document.querySelectorAll('[data-resume-course]')];
    eq(btns.length, 2, 'expected one resume entry per course');
    assert(btns.some(b => b.dataset.resumeCourse === 'db') && btns.some(b => b.dataset.resumeCourse === 'acct'),
      'a course session is missing');
    second.document.querySelector('[data-resume-course="db"]').click();
    eq(ev(second.window, 'state.course.id'), 'db', 'wrong course resumed');
    eq(ev(second.window, 'state.answers[0]'), 1, 'db answer not restored');
  });

  it('exiting training keeps the session and the course page offers to resume it', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    clickOption(document, 0, 1);
    document.querySelector('#quitBtn').click();
    eq(ev(window, 'state.view'), 'course', 'quit did not return to the course');
    const btn = document.querySelector('#courseResumeBtn');
    assert(btn, 'course resume banner missing after exit');
    includes(btn.textContent, 'استكمال', 'banner action label');
    btn.click();
    eq(ev(window, 'state.view'), 'quiz', 'banner did not resume the quiz');
    eq(ev(window, 'state.answers[0]'), 1, 'exit lost the answer');
  });

  it('a finished session with mistakes resumes into re-solving them and disappears after a perfect retry', () => {
    const first = boot();
    openCourseReady(first.document, first.window);
    startQuizByClick(first.document);
    ev(first.window, 'state.quiz.forEach((q, i) => { state.answers[i] = i < 3 ? (q.ans + 1) % q.opts.length : q.ans; })');
    first.document.querySelector('#finishBtn').click();   // all answered: finishes directly
    eq(ev(first.window, 'state.view'), 'result', 'did not reach the result');
    const second = boot({ storage: Object.fromEntries(first.storage.entries()) });
    const res = second.document.querySelector('[data-resume-course="db"]');
    assert(res, 'finished-with-mistakes session not offered for resume');
    res.click();
    eq(ev(second.window, 'state.view'), 'quiz', 'resume did not enter the retry quiz');
    eq(ev(second.window, 'state.quiz.length'), 3, 'retry should contain only the wrong questions');
    eq(ev(second.window, 'state.mode'), 'study', 'retry should use study feedback');
    for (let i = 0; i < 3; i++) {
      const q = ev(second.window, `state.quiz[${i}]`);
      clickOption(second.document, i, q.ans);
    }
    second.document.querySelector('#finishBtn').click();
    eq(ev(second.window, 'state.view'), 'result', 'perfect retry did not finish');
    ev(second.window, 'goHome()');
    eq(second.document.querySelector('[data-resume-course="db"]'), null, 'session survived a perfect retry');
    eq(second.window.localStorage.getItem(SKEY), null, 'legacy session survived a perfect retry');
  });

  it('a perfect finish leaves no resumable session for the course', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    ev(window, 'state.quiz.forEach((q, i) => { state.answers[i] = q.ans; })');
    document.querySelector('#finishBtn').click();
    eq(ev(window, 'state.view'), 'result', 'perfect run did not finish');
    ev(window, 'goHome()');
    eq(document.querySelector('[data-resume-course="db"]'), null, 'perfect finish still offers resume');
  });

  it('writes the per-course session map shortly after answering (debounced)', async () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    clickOption(document, 0, 1);
    await new Promise(resolve => setTimeout(resolve, 400));
    const map = JSON.parse(window.localStorage.getItem('qb.sessions.v1') || '{}');
    assert(map.db, 'per-course session map not written');
    eq(map.db.answers['0'], 1, 'map entry does not carry the answer');
  });

  it('a newer legacy session wins over an older per-course entry', () => {
    const first = boot();
    openCourseReady(first.document, first.window);
    startQuizByClick(first.document);
    const q0 = ev(first.window, 'state.quiz[0]');
    const firstPick = (q0.ans + 1) % q0.opts.length;
    const secondPick = (firstPick + 1) % q0.opts.length;
    clickOption(first.document, 0, firstPick);
    // Re-answer inside the map-write debounce window: qb.session is newer.
    first.document.querySelector('[data-reset="0"]').click();
    clickOption(first.document, 0, secondPick);
    const second = boot({ storage: Object.fromEntries(first.storage.entries()) });
    second.document.querySelector('[data-resume-course="db"]').click();
    eq(ev(second.window, 'state.answers[0]'), secondPick,
      'stale per-course entry shadowed the newer legacy session');
  });

  it('shows no course resume banner for a legacy perfect-result session', () => {
    const first = boot();
    openCourseReady(first.document, first.window);
    startQuizByClick(first.document);
    const sess = JSON.parse(first.window.localStorage.getItem(SKEY));
    sess.view = 'result';
    sess.quiz.forEach((q, i) => { sess.answers[i] = q.ans; });
    const { document, window } = boot({ storage: { [SKEY]: JSON.stringify(sess) } });
    ev(window, "openCourse('db')");
    eq(document.querySelector('#courseResumeBtn'), null, 'banner shown for a perfect result');
  });

  it('ignores a corrupted session instead of crashing', () => {
    const { window, document } = boot({
      seed: { [SKEY]: { courseId: 'acct', quiz: [{ q: 1 }], answers: {}, idx: 0 } },
    });
    eq(document.querySelector('#resumeBtn'), null, 'corrupt session offered for resume');
    assert(document.querySelector('[data-course]'), 'home screen did not render');
  });
});

group('TIMER · exam deadline', () => {
  it('sets a deadline when the timer is enabled', () => {
    const { document, window } = boot({
      seed: { 'qb.examSettings': { count: 'all', timerEnabled: true, timerMinutes: 30 } },
    });
    openCourseReady(document, window);
    setMode(document, 'exam');
    startQuizByClick(document);
    const deadline = ev(window, 'state.deadline');
    assert(Number.isFinite(deadline), 'no deadline set');
    const minutes = Math.round((deadline - Date.now()) / 60000);
    eq(minutes, 30, 'deadline is not 30 minutes out');
    assert(document.querySelector('#timerPill'), 'timer pill not rendered');
  });

  it('has no deadline in study mode', () => {
    const { document, window } = boot({
      seed: { 'qb.examSettings': { count: 'all', timerEnabled: true, timerMinutes: 30 } },
    });
    openCourseReady(document, window);
    startQuizByClick(document);
    eq(ev(window, 'state.deadline'), null, 'study mode got a deadline');
  });

  it('uses the configured duration', () => {
    const { document, window } = boot({
      seed: { 'qb.examSettings': { count: 'all', timerEnabled: true, timerMinutes: 120 } },
    });
    openCourseReady(document, window);
    setMode(document, 'exam');
    startQuizByClick(document);
    const minutes = Math.round((ev(window, 'state.deadline') - Date.now()) / 60000);
    eq(minutes, 120, 'custom duration ignored');
  });

  it('auto-submits when the deadline passes', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    setMode(document, 'exam');
    startQuizByClick(document);
    ev(window, 'state.deadline = Date.now() - 1000; startExamTimer();');
    eq(ev(window, 'state.view'), 'result', 'did not submit after the deadline');
    eq(ev(window, 'state.timeExpired'), true, 'timeExpired flag not set');
    includes(text(document), 'انتهى وقت الامتحان', 'expiry message');
  });

  it('announces once when under a minute remains', () => {
    const { document, window } = boot({
      seed: { 'qb.examSettings': { count: 'all', timerEnabled: true, timerMinutes: 30 } },
    });
    openCourseReady(document, window);
    setMode(document, 'exam');
    startQuizByClick(document);
    ev(window, 'state.deadline = Date.now() + 30000; startExamTimer();');
    const alertBox = document.querySelector('#timerAlert');
    assert(alertBox, 'timer live region missing');
    includes(alertBox.textContent, 'أقل من دقيقة', 'one-minute announcement');
  });

  it('formats remaining time correctly', () => {
    const { window } = boot();
    eq(ev(window, 'formatRemaining(65000)'), '01:05', 'mm:ss format');
    eq(ev(window, 'formatRemaining(0)'), '00:00', 'zero format');
    eq(ev(window, 'formatRemaining(-5000)'), '00:00', 'negative clamps to zero');
    eq(ev(window, 'formatRemaining(600000)'), '10:00', 'ten minutes');
  });
});

group('REVIEW · mastery queue', () => {
  it('a wrong answer makes the question due immediately at level 0', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    clickOption(document, 0, (q0.ans + 1) % q0.opts.length);
    const m = JSON.parse(window.localStorage.getItem(MKEY));
    eq(m.items[q0.id].level, 0, 'level after a miss');
    eq(m.items[q0.id].wrong, 1, 'wrong count');
    eq(m.items[q0.id].streak, 0, 'streak');
    assert(m.items[q0.id].due <= Date.now(), 'not due immediately');
  });

  it('a correct answer promotes the level and schedules the next review', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    clickOption(document, 0, q0.ans);
    const rec = JSON.parse(window.localStorage.getItem(MKEY)).items[q0.id];
    eq(rec.level, 1, 'level after one correct');
    const days = Math.round((rec.due - Date.now()) / 86400000);
    eq(days, 1, 'next review should be one day out');
  });

  it('repeated correct answers walk the interval ladder', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    const expectedDays = [1, 3, 7, 14, 28];
    for (let step = 0; step < expectedDays.length; step++) {
      document.querySelector('[data-reset="0"]')
        .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
      clickOption(document, 0, q0.ans);
      const rec = JSON.parse(window.localStorage.getItem(MKEY)).items[q0.id];
      eq(rec.level, step + 1, `level after ${step + 1} correct`);
      eq(Math.round((rec.due - Date.now()) / 86400000), expectedDays[step],
        `interval at level ${step + 1}`);
    }
  });

  it('caps the level so intervals cannot grow forever', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    for (let i = 0; i < 12; i++) {
      document.querySelector('[data-reset="0"]')
        .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
      clickOption(document, 0, q0.ans);
    }
    const rec = JSON.parse(window.localStorage.getItem(MKEY)).items[q0.id];
    const maxLevel = ev(window, 'MASTERY_MAX_LEVEL');
    eq(rec.level, maxLevel, 'level exceeded the cap');
    const maxDays = ev(window, 'MASTERY_INTERVALS[MASTERY_MAX_LEVEL]');
    eq(Math.round((rec.due - Date.now()) / 86400000), maxDays, 'interval exceeded the cap');
  });

  it('a later mistake sends a mastered question back to practice', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    for (let i = 0; i < 5; i++) {
      document.querySelector('[data-reset="0"]')
        .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
      clickOption(document, 0, q0.ans);
    }
    eq(JSON.parse(window.localStorage.getItem(MKEY)).items[q0.id].level, 5, 'should be mastered');
    document.querySelector('[data-reset="0"]')
      .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    clickOption(document, 0, (q0.ans + 1) % q0.opts.length);
    const rec = JSON.parse(window.localStorage.getItem(MKEY)).items[q0.id];
    eq(rec.level, 0, 'must drop to level 0 after a miss');
    assert(rec.due <= Date.now(), 'must be due immediately again');
  });

  it('revealing the answer does not count as mastery', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    document.querySelector('[data-reveal="0"]')
      .dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    const rec = JSON.parse(window.localStorage.getItem(MKEY)).items[q0.id];
    eq(rec.level, 0, 'reveal must not promote');
    assert(rec.due <= Date.now(), 'revealed question must stay due');
  });

  it('does not queue a question that is not due yet', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    clickOption(document, 0, q0.ans);           // level 1, due tomorrow
    ev(window, 'goHome()');
    const btn = document.querySelector('#reviewBtn');
    assert(btn.disabled, 'review button should be disabled: nothing is due');
  });

  it('an overdue question becomes due again once its date passes', () => {
    const { window } = boot();
    ev(window, `
      const it = DATA.find(c=>c.id==='db').sections[0].items[0];
      updateMastery(it, it.ans, Date.now() - 5 * 86400000);   // promoted 5 days ago
      updateMastery(it, it.ans, Date.now() - 5 * 86400000);
    `);
    eq(ev(window, 'dueCount(Date.now())'), 1, 'overdue question not queued');
    const due = ev(window, 'dueQuestions(Date.now())');
    eq(due.length, 1, 'dueQuestions length');
    eq(due[0].it.id, ev(window, "DATA.find(c=>c.id==='db').sections[0].items[0].id"), 'wrong question queued');
  });

  it('a level-5 question is scheduled 28 days out, not retired', () => {
    const { window } = boot();
    /* Answer "now" five times so `due` is measured from today, which is what
       the learner experiences. */
    ev(window, `
      const it = DATA.find(c=>c.id==='db').sections[0].items[0];
      for (let i = 0; i < 5; i++) updateMastery(it, it.ans, Date.now());
    `);
    const rec = ev(window, "loadMastery().items[DATA.find(c=>c.id==='db').sections[0].items[0].id]");
    eq(rec.level, 5, 'level');
    /* The interval table promises a review every 28 days at the top level,
       so the question must keep a future date rather than disappear. */
    eq(Math.round((rec.due - Date.now()) / 86400000), 28, 'level 5 must be due 28 days later');
    eq(ev(window, 'dueCount(Date.now())'), 0, 'not due yet — 28 days out');
  });

  it('a level-5 question comes back for review once its 28 days pass', () => {
    const { window } = boot();
    ev(window, `
      const it = DATA.find(c=>c.id==='db').sections[0].items[0];
      for (let i = 0; i < 5; i++) updateMastery(it, it.ans, Date.now());
      /* jump the clock past the 28-day appointment */
      const m = loadMastery();
      m.items[it.id].due = Date.now() - 1000;
      store.set('qb.mastery.v1', m);
    `);
    eq(ev(window, 'dueCount(Date.now())'), 1, 'an overdue level-5 question must be due again');
    eq(ev(window, 'dueQuestions(Date.now())').length, 1, 'and must be in the queue');
    eq(ev(window, 'dueQuestions(Date.now())[0].rec.level'), 5, 'still level 5');
  });

  it('a stable question that is not yet due stays out of the queue', () => {
    const { window } = boot();
    ev(window, `
      const it = DATA.find(c=>c.id==='db').sections[0].items[0];
      for (let i = 0; i < 5; i++) updateMastery(it, it.ans, Date.now());
    `);
    eq(ev(window, 'dueCount(Date.now())'), 0, 'not due for 28 days');
    eq(ev(window, 'dueQuestions(Date.now())').length, 0, 'queue empty');
  });

  it('shows the mastery breakdown on the home screen', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    clickOption(document, 0, ev(window, 'state.quiz[0].ans'));
    ev(window, 'goHome()');
    includes(text(document), 'مستويات الإتقان', 'mastery bars missing');
    includes(text(document), 'المراجعة الذكية', 'panel title');
  });

  it('migrates the legacy mistake log on first load', () => {
    const legacy = {
      'ethics-mcq-5f9398df184a5c7c': {
        questionId: 'ethics-mcq-5f9398df184a5c7c', courseId: 'ethics',
        wrongCount: 2, correctCount: 0, correctStreak: 0,
        lastAttemptAt: Date.now() - 1000,
      },
    };
    const { window } = boot({ seed: { [RKEY]: legacy } });
    const m = JSON.parse(window.localStorage.getItem(MKEY));
    assert(m && m.items, 'mastery model not created');
    const migrated = m.items['ethics-mcq-5f9398df184a5c7c'];
    assert(migrated, 'legacy record not migrated');
    eq(migrated.level, 0, 'migrated level');
    eq(migrated.wrong, 2, 'migrated wrong count');
    assert(migrated.due <= Date.now(), 'migrated record should be due immediately');
  });

  it('keeps the legacy key intact for one release', () => {
    const legacy = { 'ethics-mcq-5f9398df184a5c7c': { questionId: 'x', wrongCount: 1, correctStreak: 0, courseId: 'ethics' } };
    const { window } = boot({ seed: { [RKEY]: legacy } });
    const raw = window.localStorage.getItem(RKEY);
    assert(raw, 'legacy key was deleted');
    eq(JSON.parse(raw)['ethics-mcq-5f9398df184a5c7c'].wrongCount, 1, 'legacy content changed');
  });

  it('never serves a question that is no longer in the bank', () => {
    // A record can outlive its question when data.json is edited. The queue must
    // skip it so a stale id can never produce a blank card.
    const stale = { ghost: { questionId: 'ghost', wrongCount: 3, correctStreak: 0, courseId: 'ethics' } };
    const { document, window } = boot({ seed: { [RKEY]: stale } });
    eq(ev(window, 'dueQuestions(Date.now()).length'), 0, 'ghost question served from the queue');
    eq(document.querySelector('#reviewBtn').disabled, true, 'review button enabled with no live questions');
  });

  it('builds a review quiz from the logged questions only', () => {
    const { document, window } = boot();
    openCourseReady(document, window);
    startQuizByClick(document);
    const q0 = ev(window, 'state.quiz[0]');
    clickOption(document, 0, (q0.ans + 1) % q0.opts.length);
    ev(window, 'goHome()');
    const btn = document.querySelector('#reviewBtn');
    assert(btn && !btn.disabled, 'review button unavailable');
    btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    eq(ev(window, 'state.isReview'), true, 'not in review mode');
    eq(ev(window, 'state.quiz.length'), 1, 'review quiz size');
    eq(ev(window, 'state.quiz[0].id'), q0.id, 'review quiz picked the wrong question');
  });
});
