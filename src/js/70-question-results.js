/* Source module: 70-question-results
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional. */
/* ---------- quiz ---------- */
function answeredCount(){ return Object.keys(state.answers).length }
function scoreNow(){
  let ok=0, bad=0;
  state.quiz.forEach((q,i)=>{
    const a = state.answers[i]; if(a===undefined || a===-1) return;
    if(a===q.ans) ok++; else bad++;
  });
  return {ok,bad};
}

function qCard(q, i, opts={}){
  const given = state.answers[i];
  const showFeedback = state.mode==='study' && given!==undefined;
  const fig = q.fig && FIGS[q.fig]
    ? `<div class="qfig"><button type="button" class="qfig-zoom" aria-label="تكبير الشكل التوضيحي للسؤال ${i+1}">`
      + `<img src="${FIGS[q.fig]}" alt="شكل توضيحي للسؤال ${i+1}" data-zoom="${q.fig}"></button>`
      + `<span class="zoombar">اضغط على الشكل لعرضه بحجم أكبر</span></div>`
    : '';
  const options = q.opts.map((o,j)=>{
    let cls = 'opt';
    if (showFeedback){
      cls += ' locked';
      if (j===q.ans) cls += ' correct';
      else if (j===given) cls += ' wrong';
    } else if (given===j) cls += ' sel';
    const mk = (state.mode==='study' && given!==undefined) ? (j===q.ans?'✓':(j===given?'✕':'')) : '';
    const selected = given === j;
    /* One tab stop per unanswered radiogroup (roving tabindex). Locked study
       groups stay programmatically focusable after the rerender, but do not
       add four dead stops to the Tab order. */
    const tabbable = !showFeedback && (selected || given === undefined && j === 0);
    const label = showFeedback
      ? (j===q.ans ? 'إجابة صحيحة' : selected ? 'إجابة خاطئة' : '')
      : '';
    return `<button type="button" class="${cls}" data-q="${i}" data-o="${j}"
      role="radio" aria-checked="${selected ? 'true' : 'false'}" tabindex="${tabbable ? '0' : '-1'}"
      ${showFeedback?'aria-disabled="true"':''}
      aria-label="${esc(LETTERS[j] || j + 1)}. ${esc(o)}${label ? ' — ' + label : ''}">
      <span class="k" aria-hidden="true">${q.secType==='tf' ? (j===0?'✓':'✗') : LETTERS[j]}</span>
      <span>${esc(o)}</span><span class="mark" aria-hidden="true">${mk}</span>
    </button>`;
  }).join('');
  const revealed = given === -1;
  const fb = showFeedback
    ? `<div class="feedback show ${revealed ? 'ok' : (given===q.ans?'ok':'bad')}" role="status" aria-live="polite">${
        revealed ? `الإجابة الصحيحة: <b>${esc(q.opts[q.ans])}</b>`
        : given===q.ans ? '✓ إجابة صحيحة'
        : `✕ إجابة غير صحيحة — الإجابة الصحيحة: <b>${esc(q.opts[q.ans])}</b>`
      }${q.note?`<div style="font-weight:600;opacity:.85;margin-top:4px">${esc(q.note)}</div>`:''}</div>`
    : '';
  const extra = opts.single ? '' : `
    <div class="q-actions">
      ${state.mode==='study' && given===undefined ? `<button class="mini" data-reveal="${i}">إظهار الإجابة</button>` : ''}
      <button class="mini" data-reset="${i}">مسح الاختيار</button>
    </div>`;
  const optCount = q.opts.length;
  return `<article class="q" id="q${i}" aria-labelledby="qh${i}">
    <div class="q-head"><div class="qnum" aria-hidden="true">${i+1}</div><div class="qtext" id="qh${i}" tabindex="-1"><span class="sr-only">السؤال ${i+1} من ${state.quiz.length}. </span>${esc(q.q)}${state.isReview?`<span class="q-source">${esc(q.courseTitle||'')} · ${esc(q.sec||'')}</span>`:''}</div></div>
    ${fig}
    <div class="opts" role="radiogroup" aria-labelledby="qh${i}" aria-describedby="qhelp${i}">
      <span class="sr-only" id="qhelp${i}">${optCount} اختيارات. استخدم أرقام 1 إلى ${optCount} أو السهمين لأعلى وأسفل لاختيار إجابة.</span>
      ${options}
    </div>
    ${fb}${extra}
  </article>`;
}

function focusOption(i, o){
  focusWithoutScroll(document.querySelector(`.opt[data-q="${i}"][data-o="${o}"]`));
}

/* F13: study mode refreshes one card + counters, not the whole quiz.
   Exam mode keeps the full render for its jump navigation. */
function updateQuizBar(){
  const bar = document.querySelector('.qbar');
  if (!bar) return;
  const {ok, bad} = scoreNow();
  const done = answeredCount(), total = state.quiz.length;
  const pct = total ? Math.round(done / total * 100) : 0;
  const prog = bar.querySelector('.progress');
  if (prog){
    prog.setAttribute('aria-valuenow', String(done));
    const fill = prog.querySelector('i');
    if (fill) fill.style.width = pct + '%';
  }
  bar.querySelectorAll('.counters .pill').forEach(pill => {
    if (pill.id === 'timerPill') return;
    if (pill.classList.contains('ok')) pill.textContent = '✓ ' + ok;
    else if (pill.classList.contains('bad')) pill.textContent = '✕ ' + bad;
    else pill.textContent = done + ' / ' + total;
  });
}
function wireQuizCard(root){
  (root || document).querySelectorAll('.opt').forEach(btn => {
    btn.onclick = () => chooseOption(+btn.dataset.q, +btn.dataset.o);
  });
  (root || document).querySelectorAll('[data-reveal]').forEach(b => {
    b.onclick = () => revealAnswer(+b.dataset.reveal);
  });
  (root || document).querySelectorAll('[data-reset]').forEach(b => {
    b.onclick = () => resetAnswer(+b.dataset.reset);
  });
}
function refreshStudyCard(i){
  if (state.mode !== 'study' || !state.quiz[i]) return false;
  const old = document.getElementById('q' + i);
  if (!old) return false;
  const tmp = document.createElement('div');
  tmp.innerHTML = qCard(state.quiz[i], i);
  const fresh = tmp.firstElementChild;
  if (!fresh) return false;
  old.replaceWith(fresh);
  wireQuizCard(fresh);
  wireZoom();      // onclick assignment: safe to re-run
  updateQuizBar();
  return true;
}
function revealAnswer(i){
  if (state.answers[i] !== undefined) return;
  clearStudyAutoAdvance();   // manual action: stay put (auto-advance is for choosing only)
  state.answers[i] = -1;
  recordAttempt(state.quiz[i], -1, state.course);
  if (state.mode === 'study' && refreshStudyCard(i)) saveSession();
  else renderQuiz();
  focusOption(i, state.quiz[i].ans);
  keepScroll(i);
}
function resetAnswer(i){
  clearStudyAutoAdvance();
  delete state.answers[i];
  updateHistorySession();
  if (state.mode === 'study' && refreshStudyCard(i)) saveSession();
  else renderQuiz();
  focusOption(i, 0);
  keepScroll(i);
}
function chooseOption(i, o, restoreFocus = true){
  const q = state.quiz[i];
  if (!q || !Number.isInteger(o) || o < 0 || o >= q.opts.length) return;
  if (state.mode === 'study' && state.answers[i] !== undefined) return;
  state.answers[i] = o;
  if (state.mode === 'study') recordAttempt(q, o, state.course);
  else updateHistorySession();
  if (state.mode === 'study' && refreshStudyCard(i)) saveSession();
  else renderQuiz();
  if (restoreFocus) focusOption(i, o);
  if (state.mode === 'study'){
    keepScroll(i);
    studyNavIndex = i;
    updateStudyNavButtons(i);
    /* Correct: 1s pause; wrong: 2s to read the right answer. */
    scheduleStudyAutoAdvance(i, o === q.ans);
  }
}
/* --qscale text-size steps (qb.textScale). */
const TEXT_SCALES = [0.9, 1, 1.15, 1.3];
let textScaleIdx = (() => {
  const saved = Number(store.get('qb.textScale', 1));
  let best = 1, bestDiff = Infinity;
  TEXT_SCALES.forEach((s, i) => { const d = Math.abs(s - saved); if (d < bestDiff){ bestDiff = d; best = i; } });
  return best;
})();
function applyTextScale(){
  document.documentElement.style.setProperty('--qscale', String(TEXT_SCALES[textScaleIdx]));
}
function updateFontButtons(){
  const minus = $('#fontMinusBtn'), plus = $('#fontPlusBtn');
  if (minus) minus.disabled = textScaleIdx <= 0;
  if (plus) plus.disabled = textScaleIdx >= TEXT_SCALES.length - 1;
}
function stepTextScale(delta){
  const nextIdx = Math.min(TEXT_SCALES.length - 1, Math.max(0, textScaleIdx + delta));
  if (nextIdx === textScaleIdx) return;
  textScaleIdx = nextIdx;
  store.set('qb.textScale', TEXT_SCALES[textScaleIdx]);
  applyTextScale();
  updateFontButtons();
}
applyTextScale();

function goToExamQuestion(index){
  if (state.mode !== 'exam' || !state.quiz.length) return;
  state.idx = Math.min(state.quiz.length - 1, Math.max(0, index));
  render();window.scrollTo(0,0);focusWithoutScroll($('#qh'+state.idx));
}

function renderQuiz(){
  clearStudyAutoAdvance();
  saveSession();
  const exam = state.mode === 'exam';
  if (!state.quiz.length){
    app.innerHTML = '<div class="empty">لا توجد أسئلة في الاختيار الحالي.</div>';
    return;
  }
  const {ok,bad} = scoreNow();
  const done = answeredCount(), total = state.quiz.length;
  const pct = Math.round(done/total*100);
  const bar = `
  <div class="qbar"><div class="wrap inner">
    <h1 class="sr-only">${esc(state.course?.title||'بنك الأسئلة')} — ${exam?'امتحان':'وضع التدريب'}</h1>
    <button class="icon-btn ghost" id="quitBtn" title="خروج">${IC.close}<span class="lbl"> خروج</span></button>
    <div class="progress" role="progressbar" aria-label="تقدم الإجابات" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><i style="width:${pct}%"></i></div>
    <div class="counters">
      ${exam&&state.deadline?'<span class="pill timer" id="timerPill">--:--</span>':''}
      <span class="pill" dir="ltr">${done} / ${total}</span>
      ${exam ? '' : `<span class="pill ok">✓ ${ok}</span><span class="pill bad">✕ ${bad}</span>`}
    </div>
    <button type="button" class="icon-btn ghost qfont-btn" id="fontMinusBtn" aria-label="تصغير خط الأسئلة" title="تصغير الخط">A−</button>
    <button type="button" class="icon-btn ghost qfont-btn" id="fontPlusBtn" aria-label="تكبير خط الأسئلة" title="تكبير الخط">A+</button>
    <span class="sr-only" id="timerAlert" role="status" aria-live="polite"></span>
    <button class="primary" id="finishBtn" style="padding:10px 18px;font-size:14px">${exam?'تسليم':'النتيجة'}</button>
  </div></div>`;

  if (exam){
    const i = state.idx, q = state.quiz[i];
    const jump = state.quiz.map((_,j)=>`<button type="button" class="${state.answers[j]!==undefined?'done':''} ${j===i?'cur':''}" data-jump="${j}" aria-label="السؤال ${j+1}${state.answers[j]!==undefined?' — تمت الإجابة':''}" ${j===i?'aria-current="step"':''}>${j+1}</button>`).join('');
    app.innerHTML = `${bar}
      <div class="exam-card">
        ${qCard(q,i,{single:true})}
        <div class="nav">
          <button class="ghost-btn" id="prevBtn" ${i===0?'disabled':''}>→ السابق</button>
          <span style="color:var(--ink-soft);font-size:13.5px;font-weight:700">السؤال ${i+1} من ${total}</span>
          ${i===total-1 ? `<button class="primary" id="finishBtn2">عرض النتيجة</button>`
                        : `<button class="primary" id="nextBtn">التالي ←</button>`}
        </div>
        <div class="jump">${jump}</div>
      </div>`;
    $('#prevBtn').onclick = () => goToExamQuestion(state.idx - 1);
    if ($('#nextBtn')) $('#nextBtn').onclick = () => goToExamQuestion(state.idx + 1);
    if ($('#finishBtn2')) $('#finishBtn2').onclick = () => requestFinish();
    document.querySelectorAll('[data-jump]').forEach(b=> b.onclick = () => goToExamQuestion(+b.dataset.jump));
  } else {
    const firstOpen = state.quiz.findIndex((_, idx) => state.answers[idx] === undefined);
    studyNavIndex = firstOpen >= 0 ? firstOpen : 0;
    app.innerHTML = `${bar}<div class="qlist">${state.quiz.map((q,i)=>qCard(q,i)).join('')}</div>
      <div class="quiz-jump">
        <div class="study-nav" role="group" aria-label="التنقل بين الأسئلة">
          <button type="button" class="study-nav-btn" id="studyPrevBtn" aria-label="السؤال السابق" title="السؤال السابق"><span aria-hidden="true">→</span><span class="study-nav-label">السابق</span></button>
          <form class="study-jump-form" id="studyJumpForm" novalidate>
            <label class="sr-only" for="studyJumpInput">الانتقال إلى رقم السؤال</label>
            <input id="studyJumpInput" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" dir="ltr" placeholder="1-${total}" aria-describedby="studyJumpHint">
            <button type="submit" class="study-jump-go" id="studyJumpGoBtn" aria-label="اذهب إلى السؤال المكتوب">اذهب</button>
          </form>
          <button type="button" class="study-nav-btn" id="studyNextBtn" aria-label="السؤال التالي" title="السؤال التالي"><span class="study-nav-label">التالي</span><span aria-hidden="true">←</span></button>
          <span class="study-nav-sep" aria-hidden="true"></span>
          <button type="button" class="quiz-jump-btn" id="jumpNextBtn" aria-label="الانتقال إلى أول سؤال غير مجاب" title="أول سؤال غير مجاب">${IC.chevDown2}</button>
          <button type="button" class="quiz-jump-btn" id="jumpTopBtn" aria-label="العودة إلى أعلى الأسئلة" title="العودة للأعلى">${IC.arrowUp}</button>
        </div>
        <span class="sr-only" id="studyJumpHint">اكتب رقم السؤال من 1 إلى ${total} ثم اضغط «اذهب» أو Enter للانتقال إليه مباشرة</span>
        <span class="sr-only" id="studyJumpMsg" role="status" aria-live="polite"></span>
      </div>`;
  }

  $('#quitBtn').onclick = leaveQuiz;
  const jumpNextBtn = $('#jumpNextBtn'), jumpTopBtn = $('#jumpTopBtn');
  if (jumpNextBtn) jumpNextBtn.onclick = jumpToNextUnanswered;
  if (jumpTopBtn) jumpTopBtn.onclick = () => {
    clearStudyAutoAdvance();
    studyNavIndex = 0;
    updateStudyNavButtons(0);
    window.scrollTo({top: 0, behavior: 'auto'});
  };
  const studyPrevBtn = $('#studyPrevBtn'), studyNextBtn = $('#studyNextBtn');
  if (studyPrevBtn) studyPrevBtn.onclick = () => stepStudyQuestion(-1);
  if (studyNextBtn) studyNextBtn.onclick = () => stepStudyQuestion(1);
  const studyJumpForm = $('#studyJumpForm');
  if (studyJumpForm) studyJumpForm.onsubmit = (e) => { e.preventDefault(); submitStudyJump(); };
  if (!exam) updateStudyNavButtons(studyNavIndex);
  $('#finishBtn').onclick = () => requestFinish();
  const fontMinusBtn = $('#fontMinusBtn'), fontPlusBtn = $('#fontPlusBtn');
  if (fontMinusBtn) fontMinusBtn.onclick = () => stepTextScale(-1);
  if (fontPlusBtn) fontPlusBtn.onclick = () => stepTextScale(1);
  updateFontButtons();
  const studyJumpInputEl = $('#studyJumpInput');
  if (studyJumpInputEl) studyJumpInputEl.onfocus = (e) => e.target.select();
  wireZoom();

  wireQuizCard(document);
  startExamTimer();
}

/* Confirm finish when unanswered remain. */
let finishReturnFocus = null;
function closeFinishConfirm(restoreFocus = true){
  const box = document.querySelector('.finish-confirm');
  if (!box) return;
  box.remove();
  document.body.classList.remove('confirm-open');
  if (restoreFocus && finishReturnFocus) focusWithoutScroll(finishReturnFocus);
  finishReturnFocus = null;
}
function requestFinish(){
  if (state.view !== 'quiz'){ finish(); return; }
  const left = state.quiz.length - answeredCount();
  if (left <= 0){ finish(); return; }
  if (document.querySelector('.finish-confirm')) return;
  clearStudyAutoAdvance();
  finishReturnFocus = document.activeElement;
  const box = document.createElement('div');
  box.className = 'finish-confirm';
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'finishConfirmTitle');
  box.setAttribute('aria-describedby', 'finishConfirmText');
  box.innerHTML = `<div class="finish-confirm-card"><h2 id="finishConfirmTitle">إنهاء الاختبار؟</h2><p id="finishConfirmText">عدد الأسئلة بدون إجابة: <b>${left}</b> من ${state.quiz.length}. ستُحسب إجاباتك الحالية كما هي عند الإنهاء.</p><div class="finish-confirm-actions"><button type="button" class="primary" id="finishConfirmNo">متابعة الأسئلة</button><button type="button" class="ghost-btn" id="finishConfirmYes">إنهاء وإظهار النتيجة</button></div></div>`;
  box.onclick = (e) => { if (e.target === box) closeFinishConfirm(); };
  box.onkeydown = (e) => {
    if (e.key === 'Escape'){ e.preventDefault(); closeFinishConfirm(); }
    else if (e.key === 'Tab'){
      const btns = [$('#finishConfirmNo', box), $('#finishConfirmYes', box)];
      const first = btns[0], last = btns[1];
      if (e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
    }
  };
  $('#finishConfirmNo', box).onclick = () => closeFinishConfirm();
  $('#finishConfirmYes', box).onclick = () => { closeFinishConfirm(); finish(); };
  document.body.appendChild(box);
  document.body.classList.add('confirm-open');
  $('#finishConfirmNo', box).focus();
}

let lightboxReturnFocus = null;
function closeLightbox(restoreFocus = true){
  const lb = document.querySelector('.lightbox');
  if (!lb) return;
  lb.remove();document.body.classList.remove('lightbox-open');
  if (restoreFocus) focusWithoutScroll(lightboxReturnFocus);
  lightboxReturnFocus = null;
}
function openLightbox(key, trigger){
  if (!Object.hasOwn(FIGS, key)) return;
  closeLightbox(false);
  lightboxReturnFocus = trigger || document.activeElement;
  const lb = document.createElement('div');
  lb.className = 'lightbox';
  lb.setAttribute('role', 'dialog');
  lb.setAttribute('aria-modal', 'true');
  lb.setAttribute('aria-label', 'الشكل التوضيحي مكبرًا');
  lb.innerHTML = `<button type="button" class="lb-x" aria-label="إغلاق الصورة المكبرة">${IC.close}</button><img src="${FIGS[key]}" alt="الشكل التوضيحي مكبرًا">`;
  lb.onclick = event => { if (event.target === lb) closeLightbox(); };
  $('.lb-x', lb).onclick = () => closeLightbox();
  lb.onkeydown = event => {
    if (event.key === 'Escape'){ event.preventDefault();event.stopPropagation();closeLightbox(); }
    else if (event.key === 'Tab'){
      /* The close button is the dialog's sole control: keep Tab inside. */
      event.preventDefault();$('.lb-x', lb).focus();
    }
  };
  document.body.appendChild(lb);
  document.body.classList.add('lightbox-open');
  $('.lb-x', lb).focus();
}
function wireZoom(){
  document.querySelectorAll('img[data-zoom]').forEach(img => {
    const trigger = img.closest('.qfig-zoom') || img;
    trigger.onclick = e => { e.stopPropagation(); openLightbox(img.dataset.zoom, trigger); };
  });
}

/* ---------- printable course sheet ----------
   Printing is deliberately independent from quiz state: the sheet is built on
   demand, appended for the print pass only, and removed afterwards. It shows no
   answer marks, feedback or notes, so the paper copy is clean and can be solved
   by hand. Question figures are embedded as data URIs and print with the sheet.
   The owner's name is a repeating, low-opacity watermark and the site link is a
   real clickable anchor, which the browser's "Save as PDF" keeps as a PDF link
   annotation. No PDF library is involved (it could not shape Arabic text
   properly anyway). */
const PRINT_SITE_URL = 'https://medo-king-01.github.io/question-bank-site/';
const PRINT_SITE_LABEL = 'medo-king-01.github.io/question-bank-site';
const PRINT_WATERMARK = 'medo king';
/* Options short enough to pair in two columns save a lot of paper without
   wrapping into an unreadable grid. Longer choices stay full width. */
const PRINT_TWO_COL_MAX = 36;
let printSheetOriginalTitle = null;
let printSheetListeners = null;

/* Chromium hides its own page header/footer (date, page URL, page number) when
   the @page margin is zero, which is the only way a page can suppress the
   proxy/preview URL the browser would otherwise stamp on every sheet. WebKit
   and Gecko do not behave the same way, so they keep normal page margins and
   the on-screen hint asks the student to untick "Headers and footers". */
function chromiumPrintEngine(){
  const ua = navigator.userAgent || '';
  if (/Firefox|FxiOS|CriOS|EdgiOS|OPiOS/.test(ua)) return false;
  return /Chrome\/|Chromium\/|Edg\/|EdgA\/|OPR\/|SamsungBrowser\//.test(ua);
}

function printSheetHTML(course){
  let n = 0;
  const total = totalQ(course);
  const mcqTotal = course.sections.filter(s => s.type === 'mcq')
    .reduce((sum, s) => sum + s.items.length, 0);
  /* Counted, not guessed: the header states how many figures travel with the
     printed copy, so a missing-image PDF is immediately visible as wrong. */
  const figTotal = course.sections.reduce((sum, s) =>
    sum + s.items.filter(it => it.fig && FIGS[it.fig]).length, 0);
  const sections = course.sections.map(section => {
    const questions = section.items.map(item => {
      n++;
      const opts = item.opts.map((opt, j) => {
        /* True/false options already read "صح / خطأ"; letters would repeat it. */
        const key = item.secType === 'tf' ? ''
          : `<b class="prt-key">${esc(LETTERS[j] || String(j + 1))}</b>`;
        return `<li class="prt-opt"><span class="prt-box" aria-hidden="true"></span>${key}<span>${esc(opt)}</span></li>`;
      }).join('');
      const fig = item.fig && FIGS[item.fig]
        ? `<figure class="prt-fig"><img src="${FIGS[item.fig]}" alt="شكل توضيحي للسؤال ${n}" loading="eager" decoding="sync"><figcaption>شكل السؤال ${n}</figcaption></figure>`
        : '';
      const twoColumns = item.opts.every(opt => String(opt).length <= PRINT_TWO_COL_MAX);
      return `<article class="prt-q">
        <div class="prt-stem"><span class="prt-no" aria-hidden="true">${n}</span><p>${esc(item.q)}</p></div>
        ${fig}
        <ul class="prt-opts${twoColumns ? ' two' : ''}" aria-label="اختيارات السؤال ${n}">${opts}</ul>
      </article>`;
    }).join('');
    return `<section class="prt-section">
      <h2 class="prt-sec"><span>${esc(section.title)}</span><small>${esc(course.title)} · ${section.type === 'tf' ? 'صح / خطأ' : 'اختيار من متعدد'} · ${section.items.length} سؤال</small></h2>
      <div class="prt-qs">${questions}</div>
    </section>`;
  }).join('');
  return `<div class="prt-watermark" aria-hidden="true">${`<span>${PRINT_WATERMARK}</span>`.repeat(9)}</div>
    <header class="prt-head">
      <div class="prt-topline">
        <p class="prt-brand">بنك الأسئلة التفاعلي — نسخة للطباعة</p>
        <p class="prt-site">الموقع: <a href="${PRINT_SITE_URL}" dir="ltr">${PRINT_SITE_LABEL}</a></p>
      </div>
      <h1>${esc(course.title)}</h1>
      <p class="prt-meta">${total} سؤالًا · ${course.sections.length} قسمًا · ${mcqTotal} اختيار من متعدد · ${total - mcqTotal} صح/خطأ${figTotal ? ` · ${figTotal} شكلًا مطبوعًا` : ''}</p>
      <p class="prt-hint">ضع علامة داخل المربع أمام الاختيار الذي تراه صحيحًا — النسخة بدون إجابات.</p>
    </header>
    ${sections}
    <footer class="prt-end">
      <p><b>${PRINT_WATERMARK}</b> — بنك الأسئلة التفاعلي</p>
      <p>رابط الموقع: <a href="${PRINT_SITE_URL}" dir="ltr">${PRINT_SITE_LABEL}</a></p>
    </footer>`;
}

/* Figures are data URIs, but an image the browser has never decoded can still
   be blank the instant window.print() runs. Opening a course warms its figures
   while the student reads the setup screen. */
function warmCourseFigures(course){
  if (!course || typeof Image !== 'function') return;
  const sources = new Set();
  course.sections.forEach(section => section.items.forEach(item => {
    if (item.fig && FIGS[item.fig]) sources.add(FIGS[item.fig]);
  }));
  sources.forEach(src => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  });
}

/* Print only once the sheet's figures are decoded; a stalled decode must never
   keep the dialog shut, so a short timeout opens it regardless. */
function whenPrintImagesReady(sheet, done){
  const waiting = Array.from(sheet.querySelectorAll('.prt-fig img'))
    .filter(img => typeof img.decode === 'function' && !img.complete);
  if (!waiting.length){ done(); return; }
  let opened = false;
  const open = () => { if (opened) return; opened = true; done(); };
  const guard = setTimeout(open, 1200);
  Promise.all(waiting.map(img => img.decode().catch(() => {})))
    .then(() => { clearTimeout(guard); requestAnimationFrame(() => requestAnimationFrame(open)); })
    .catch(() => { clearTimeout(guard); open(); });
}

function closePrintSheet(restoreTitle = true){
  const sheet = document.getElementById('printSheet');
  if (sheet) sheet.remove();
  document.body.classList.remove('printing-course');
  document.body.classList.remove('print-zero-margin');
  const pageStyle = document.getElementById('printPageStyle');
  if (pageStyle) pageStyle.remove();
  if (printSheetListeners){
    window.removeEventListener('afterprint', printSheetListeners.after);
    window.removeEventListener('focus', printSheetListeners.refocus);
    printSheetListeners = null;
  }
  if (restoreTitle && printSheetOriginalTitle !== null) document.title = printSheetOriginalTitle;
  printSheetOriginalTitle = null;
}

function printCourse(course){
  if (!course || typeof course.id !== 'string' || !totalQ(course)) return;
  closePrintSheet();
  const sheet = document.createElement('div');
  sheet.className = 'print-sheet';
  sheet.id = 'printSheet';
  sheet.innerHTML = printSheetHTML(course);
  document.body.appendChild(sheet);
  document.body.classList.add('printing-course');
  if (chromiumPrintEngine()){
    /* Zero page margin + cloned padding keeps real margins on every page
       while removing the browser-stamped URL/footer entirely. */
    document.body.classList.add('print-zero-margin');
    const pageStyle = document.createElement('style');
    pageStyle.id = 'printPageStyle';
    pageStyle.textContent = '@page{size:A4;margin:0}';
    document.head.appendChild(pageStyle);
  }
  printSheetOriginalTitle = document.title;
  /* Chrome and Firefox use document.title as the suggested PDF file name. */
  document.title = `${course.title} — أسئلة للطباعة`;
  /* Most engines fire afterprint when the dialog closes; the refocus path
     covers mobile/Safari. The short guard ignores a stray focus from the
     click itself so a sheet can never be removed before the dialog reads it. */
  const startedAt = Date.now();
  const after = () => closePrintSheet();
  const refocus = () => { if (Date.now() - startedAt >= 400) closePrintSheet(); };
  printSheetListeners = {after, refocus};
  window.addEventListener('afterprint', after);
  window.addEventListener('focus', refocus);
  whenPrintImagesReady(sheet, () => {
    try{ window.print(); }
    catch(err){ closePrintSheet(); }
  });
}

/* Study navigation dock + auto-advance after answering. */
let STUDY_AUTO_ADVANCE_MS = 2000;   // let (not const) so tests can shorten it
let STUDY_CORRECT_ADVANCE_MS = 1000;  // correct-answer pause (tests shorten it too)
let studyNavIndex = 0;              // last targeted question (0-based)
let studyAutoTimer = null;
let studyAutoFrom = -1;

function clearStudyAutoAdvance(){
  if (studyAutoTimer !== null){ clearTimeout(studyAutoTimer); studyAutoTimer = null; }
  studyAutoFrom = -1;
}
function scheduleStudyAutoAdvance(i, correct){
  clearStudyAutoAdvance();
  if (state.view !== 'quiz' || state.mode !== 'study') return;
  if (i < 0 || i >= state.quiz.length - 1) return;   // last question: stay
  if (state.studyAutoAdvance === false) return;       // turned off in setup
  studyAutoFrom = i;
  studyAutoTimer = setTimeout(() => {
    studyAutoTimer = null;
    const from = studyAutoFrom;
    studyAutoFrom = -1;
    if (state.view !== 'quiz' || state.mode !== 'study') return;
    if (from < 0 || state.answers[from] === undefined) return;  // reset meanwhile
    focusStudyQuestion(from + 1);
  }, correct ? STUDY_CORRECT_ADVANCE_MS : STUDY_AUTO_ADVANCE_MS);
}
function clampStudyIndex(i){
  const total = state.quiz.length;
  if (!total) return 0;
  return Math.min(total - 1, Math.max(0, i));
}
function viewportStudyIndex(){
  const top = document.querySelector('.top'), qb = document.querySelector('.qbar');
  const line = (top ? top.getBoundingClientRect().height : 0)
             + (qb ? qb.getBoundingClientRect().height : 0) + 60;
  let found = -1, nearest = -1, best = Infinity;
  document.querySelectorAll('.q').forEach(el => {
    const r = el.getBoundingClientRect();
    if (!(r.height > 0)) return;
    const idx = Number(el.id.replace('q', ''));
    if (!Number.isInteger(idx)) return;
    if (r.top <= line && r.bottom > line) found = idx;
    const d = Math.abs(r.top - line);
    if (d < best){ best = d; nearest = idx; }
  });
  return found >= 0 ? found : nearest;
}
function currentStudyIndex(){
  const fromView = viewportStudyIndex();
  if (fromView >= 0) return fromView;
  const active = document.activeElement;
  const card = active && active.closest ? active.closest('.q') : null;
  if (card && /^q\d+$/.test(card.id)) return clampStudyIndex(Number(card.id.slice(1)));
  return clampStudyIndex(studyNavIndex);
}
function updateStudyNavButtons(i){
  const total = state.quiz.length;
  if (!total) return;
  const cur = clampStudyIndex(i);
  const prev = $('#studyPrevBtn'), next = $('#studyNextBtn'), input = $('#studyJumpInput');
  if (prev) prev.disabled = cur <= 0;
  if (next) next.disabled = cur >= total - 1;
  if (input && document.activeElement !== input) input.value = String(cur + 1);
  /* Outline the current card. */
  document.querySelectorAll('.q.q-current').forEach(el => el.classList.remove('q-current'));
  const card = document.getElementById('q' + cur);
  if (card) card.classList.add('q-current');
}
function focusStudyQuestion(i){
  const t = clampStudyIndex(i);
  studyNavIndex = t;
  updateStudyNavButtons(t);
  keepScroll(t);
  focusWithoutScroll(document.getElementById('qh' + t));
}
function goStudyQuestion(i){
  clearStudyAutoAdvance();
  focusStudyQuestion(i);
}
function stepStudyQuestion(delta){
  goStudyQuestion(currentStudyIndex() + delta);
}
/* Jump to the first unanswered card (or finish button when none left). */
function jumpToNextUnanswered(){
  clearStudyAutoAdvance();
  const i = state.quiz.findIndex((_, idx) => state.answers[idx] === undefined);
  if (i < 0){ const fb = $('#finishBtn'); if (fb) fb.focus(); return; }
  const msg = $('#studyJumpMsg');
  if (msg) msg.textContent = `تم الانتقال إلى أول سؤال بدون إجابة: السؤال ${i + 1} من ${state.quiz.length} — متبقي ${state.quiz.length - answeredCount()} بدون إجابة`;
  focusStudyQuestion(i);
}
function parseStudyJumpInput(raw){
  const normalised = String(raw == null ? '' : raw).trim()
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  if (!/^\d+$/.test(normalised)) return NaN;
  return parseInt(normalised, 10);
}
function submitStudyJump(){
  const input = $('#studyJumpInput');
  if (!input) return;
  const msg = $('#studyJumpMsg');
  const n = parseStudyJumpInput(input.value);
  if (!Number.isInteger(n) || n < 1 || n > state.quiz.length){
    input.setAttribute('aria-invalid', 'true');
    if (typeof input.select === 'function') input.select();
    if (msg) msg.textContent = `يرجى إدخال رقم سؤال صحيح من 1 إلى ${state.quiz.length}`;
    return;
  }
  input.removeAttribute('aria-invalid');
  if (msg) msg.textContent = `تم الانتقال إلى السؤال ${n} من ${state.quiz.length}`;
  goStudyQuestion(n - 1);
}
/* Scroll sync + manual-interaction cancellation for auto-advance. */
let studyScrollRaf = 0;
function syncStudyNavFromViewport(){
  if (state.view !== 'quiz' || state.mode !== 'study') return;
  const i = viewportStudyIndex();
  if (i < 0) return;
  if (studyAutoTimer !== null && i !== studyAutoFrom) clearStudyAutoAdvance();
  studyNavIndex = i;
  updateStudyNavButtons(i);
}
window.addEventListener('scroll', () => {
  if (studyScrollRaf) return;
  studyScrollRaf = requestAnimationFrame(() => { studyScrollRaf = 0; syncStudyNavFromViewport(); });
}, {passive: true});
document.addEventListener('pointerdown', (e) => {
  const t = e.target;
  if (t && t.closest && (t.closest('.quiz-jump') || t.closest('.q') || t.closest('.qbar'))) clearStudyAutoAdvance();
}, {passive: true});
document.addEventListener('focusin', (e) => {
  const t = e.target;
  if (t && t.closest && (t.closest('.quiz-jump') || t.closest('.q') || t.closest('.qbar'))) clearStudyAutoAdvance();
}, {passive: true});
document.addEventListener('wheel', () => clearStudyAutoAdvance(), {passive: true});
document.addEventListener('touchmove', () => clearStudyAutoAdvance(), {passive: true});
document.addEventListener('keydown', (e) => {
  if (studyAutoTimer === null) return;
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' '].includes(e.key)) clearStudyAutoAdvance();
});

function keepScroll(i){
  const el = document.getElementById('q'+i);
  if (!el) return;
  syncBars();
  const top = document.querySelector('.top'), qb = document.querySelector('.qbar');
  const off = (top ? top.getBoundingClientRect().height : 0) +
              (qb ? qb.getBoundingClientRect().height : 0) + 10;
  const y = el.getBoundingClientRect().top + window.pageYOffset - off;
  window.scrollTo({top: Math.max(0, y), behavior:'auto'});
}

/* ---------- result ---------- */
function finish(timeExpired=false){
  if(state.view==='result')return;
  clearStudyAutoAdvance();
  stopExamTimer();if(timeExpired)state.timeExpired=true;
  closeHistorySession(true);
  if(state.mode==='exam'&&!state.examRecorded){
    recordAttemptBatch(state.quiz.map((q,i)=>({q, answer:state.answers[i]===undefined?-2:state.answers[i]})), state.course);
    state.examRecorded=true;
  }
  state.view='result';state.reviewed=true;
  const {ok}=scoreNow(),total=state.quiz.length,pct=total?Math.round(ok/total*100):0;
  const best=loadBestScores();
  const realCourse = !state.isReview && DATA.some(c=>c.id===state.course?.id && totalQ(c));
  if(realCourse && (!Object.hasOwn(best,state.course.id)||pct>best[state.course.id])){
    best[state.course.id]=pct;store.set('qb.best',best);
  }
  render();window.scrollTo(0,0);focusWithoutScroll($('.rtitle'));
}

function renderResult(){
  saveSession();
  const {ok,bad} = scoreNow();
  const total = state.quiz.length;
  const pct = total? Math.round(ok/total*100) : 0;
  const color = pct>=80 ? 'var(--ok)' : pct>=50 ? 'var(--warn)' : 'var(--bad)';
  const encouragement = pct>=90
    ? {message:'ممتاز جدًا! جاهز للفاينل', image:'src/mascot/encouragement-1.webp'}
    : pct>=75
      ? {message:'نتيجة قوية، كمّل مراجعة الأخطاء', image:'src/mascot/encouragement-2.webp'}
      : pct>=50
        ? {message:'أساس جيد — راجع الأسئلة التي أخطأت فيها.', image:'src/mascot/encouragement-3.webp'}
        : {message:'محاولة أولى، ركّز على المراجعة ثم أعد المحاولة.', image:'src/mascot/encouragement-4.webp'};
  const wrong = state.quiz.map((q,i)=>({q,i,a:state.answers[i]}))
    .filter(x=>x.a===undefined||x.a===-1||x.a!==x.q.ans);
  const skipped = state.quiz.filter((q,i)=>state.answers[i]===undefined || state.answers[i]===-1).length;
  const review = wrong.map(({q,i,a})=>`
    <div class="rev-item">
      <div class="rev-q">${i+1}. ${esc(q.q)}</div>
      ${q.courseTitle?`<div class="rev-line"><b>المقرر:</b> <span>${esc(q.courseTitle)}</span></div>`:''}
      <div class="rev-line bad"><b>إجابتك:</b> <span>${a===undefined||a===-1?'لم تحل السؤال':esc(q.opts[a])}</span></div>
      <div class="rev-line ok"><b>الصحيحة:</b> <span>${esc(q.opts[q.ans])}</span></div>
      ${q.note?`<div class="rev-line" style="color:var(--ink-soft)"><b>ملاحظة:</b> <span>${esc(q.note)}</span></div>`:''}
    </div>`).join('');
  app.innerHTML = `
  <div class="result">
    <div class="ring" style="--p:${pct};--rc:${color}"><div><b style="color:${color}">${pct}%</b><span>${ok} من ${total}</span></div></div>
    <div class="result-encouragement">
      <img class="result-mascot" src="${encouragement.image}" width="256" height="341" alt="" aria-hidden="true" decoding="async">
      <div class="result-copy">
        <h1 class="rtitle" tabindex="-1">${state.timeExpired?'انتهى وقت الامتحان':encouragement.message}</h2>
        <p class="rsub">${esc(state.course.title)}${state.timeExpired?' • تم تسليم الإجابات تلقائيًا':''}${skipped?` • ${skipped} سؤال بدون إجابة`:''}</p>
      </div>
    </div>
    <div class="rstats">
      <div class="rstat"><b style="color:var(--ok)">${ok}</b><span>صحيحة</span></div>
      <div class="rstat"><b style="color:var(--bad)">${bad}</b><span>خاطئة</span></div>
      <div class="rstat"><b>${total}</b><span>إجمالي</span></div>
    </div>
    <div class="actions">
      <button class="primary" id="againAll">إعادة كل الأسئلة</button>
      ${wrong.length?`<button class="ghost-btn" id="againWrong">إعادة الأخطاء فقط (${wrong.length})</button>`:''}
      <button class="ghost-btn" id="backCourse">${SPECIAL_COURSES[state.course?.id]?.back==='analytics'?'العودة للتحليلات':state.isReview?'العودة للرئيسية':'رجوع للمقرر'}</button>
    </div>
    ${wrong.length?`<div class="review"><h3>مراجعة الأخطاء</h3>${review}</div>`:''}
  </div>`;
  $('#againAll').onclick=()=>startQuiz(state.quiz.slice(),{review:state.isReview});
  if($('#againWrong'))$('#againWrong').onclick=()=>startQuiz(wrong.map(w=>w.q),{review:state.isReview});
  $('#backCourse').onclick=leaveQuiz;
}
