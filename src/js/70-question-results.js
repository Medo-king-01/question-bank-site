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
  state.answers[i] = -1;
  recordAttempt(state.quiz[i], -1, state.course);
  if (state.mode === 'study' && refreshStudyCard(i)) saveSession();
  else renderQuiz();
  focusOption(i, state.quiz[i].ans);
  keepScroll(i);
}
function resetAnswer(i){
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
  if (state.mode === 'study') keepScroll(i);
}
function goToExamQuestion(index){
  if (state.mode !== 'exam' || !state.quiz.length) return;
  state.idx = Math.min(state.quiz.length - 1, Math.max(0, index));
  render();window.scrollTo(0,0);focusWithoutScroll($('#qh'+state.idx));
}

function renderQuiz(){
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
    if ($('#finishBtn2')) $('#finishBtn2').onclick = () => finish();
    document.querySelectorAll('[data-jump]').forEach(b=> b.onclick = () => goToExamQuestion(+b.dataset.jump));
  } else {
    app.innerHTML = `${bar}<div class="qlist">${state.quiz.map((q,i)=>qCard(q,i)).join('')}</div>
      <div class="quiz-jump">
        <button type="button" class="quiz-jump-btn" id="jumpNextBtn" aria-label="الانتقال إلى أول سؤال غير مجاب" title="أول سؤال غير مجاب">${IC.chevDown2}</button>
        <button type="button" class="quiz-jump-btn" id="jumpTopBtn" aria-label="العودة إلى أعلى الأسئلة" title="العودة للأعلى">${IC.arrowUp}</button>
      </div>`;
  }

  $('#quitBtn').onclick = leaveQuiz;
  const jumpNextBtn = $('#jumpNextBtn'), jumpTopBtn = $('#jumpTopBtn');
  if (jumpNextBtn) jumpNextBtn.onclick = jumpToNextUnanswered;
  if (jumpTopBtn) jumpTopBtn.onclick = () => window.scrollTo({top: 0, behavior: 'auto'});
  $('#finishBtn').onclick = () => finish();
  wireZoom();

  wireQuizCard(document);
  startExamTimer();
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

/* UX: with 100+ questions on one study page, jump straight to the first
   unanswered card (or to the finish button when everything is answered). */
function jumpToNextUnanswered(){
  const i = state.quiz.findIndex((_, idx) => state.answers[idx] === undefined);
  if (i < 0){ const fb = $('#finishBtn'); if (fb) fb.focus(); return; }
  keepScroll(i);
  focusWithoutScroll(document.getElementById('qh' + i));
}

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
