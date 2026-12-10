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
    ? `<div class="qfig"><img src="${FIGS[q.fig]}" alt="شكل توضيحي" data-zoom="${q.fig}">`
      + `<span class="zoombar">اضغط على الشكل لعرضه بحجم أكبر</span></div>`
    : '';
  const options = q.opts.map((o,j)=>{
    let cls = 'opt';
    if (state.mode==='study' && given!==undefined){
      cls += ' locked';
      if (j===q.ans) cls += ' correct';
      else if (j===given) cls += ' wrong';
    } else if (given===j) cls += ' sel';
    const mk = (state.mode==='study' && given!==undefined) ? (j===q.ans?'✓':(j===given?'✕':'')) : '';
    const selected = given === j;
    const label = state.mode==='study' && given!==undefined
      ? (j===q.ans ? 'إجابة صحيحة' : selected ? 'إجابة خاطئة' : '')
      : '';
    return `<button type="button" class="${cls}" data-q="${i}" data-o="${j}"
      role="radio" aria-checked="${selected ? 'true' : 'false'}"
      ${state.mode==='study'&&given!==undefined?'aria-disabled="true"':''}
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
    <div class="q-head"><div class="qnum" aria-hidden="true">${i+1}</div><div class="qtext" id="qh${i}"><span class="sr-only">السؤال ${i+1} من ${state.quiz.length}. </span>${esc(q.q)}${state.isReview?`<span class="q-source">${esc(q.courseTitle||'')} · ${esc(q.sec||'')}</span>`:''}</div></div>
    ${fig}
    <div class="opts" role="radiogroup" aria-labelledby="qh${i}" aria-describedby="qhelp${i}">
      <span class="sr-only" id="qhelp${i}">${optCount} اختيارات. استخدم أرقام 1 إلى ${optCount} أو الأسهم للتنقل.</span>
      ${options}
    </div>
    ${fb}${extra}
  </article>`;
}

function renderQuiz(){
  saveSession();
  const c = state.course;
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
    <button class="icon-btn ghost" id="quitBtn" title="خروج">✕<span class="lbl"> خروج</span></button>
    <div class="progress"><i style="width:${pct}%"></i></div>
    <div class="counters">
      ${exam&&state.deadline?'<span class="pill timer" id="timerPill">--:--</span>':''}
      <span class="pill">${done} / ${total}</span>
      ${exam ? '' : `<span class="pill ok">✓ ${ok}</span><span class="pill bad">✕ ${bad}</span>`}
    </div>
    <button class="primary" id="finishBtn" style="padding:10px 18px;font-size:14px">${exam?'تسليم':'النتيجة'}</button>
  </div></div>`;

  if (exam){
    const i = state.idx, q = state.quiz[i];
    const jump = state.quiz.map((_,j)=>`<button class="${state.answers[j]!==undefined?'done':''} ${j===i?'cur':''}" data-jump="${j}">${j+1}</button>`).join('');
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
    $('#prevBtn').onclick = () => { if(state.idx>0){ state.idx--; render(); } };
    if ($('#nextBtn')) $('#nextBtn').onclick = () => { state.idx++; render(); window.scrollTo(0,0); };
    if ($('#finishBtn2')) $('#finishBtn2').onclick = () => finish();
    document.querySelectorAll('[data-jump]').forEach(b=> b.onclick = () => { state.idx = +b.dataset.jump; render(); window.scrollTo(0,0); });
  } else {
    app.innerHTML = `${bar}<div class="qlist">${state.quiz.map((q,i)=>qCard(q,i)).join('')}</div>`;
  }

  $('#quitBtn').onclick = () => { state.isReview ? goHome() : openCourse(state.course.id); };
  $('#finishBtn').onclick = () => finish();
  wireZoom();

  document.querySelectorAll('.opt').forEach(btn => {
    btn.onclick = () => {
      const i = +btn.dataset.q, o = +btn.dataset.o;
      if (state.mode==='study' && state.answers[i]!==undefined) return;
      state.answers[i] = o;
      if(state.mode==='study')recordAttempt(state.quiz[i],o,state.course);
      if (state.mode==='study'){ renderQuiz(); keepScroll(i); }
      else { renderQuiz(); }
    };
  });
  document.querySelectorAll('[data-reveal]').forEach(b => b.onclick = () => {
    const i = +b.dataset.reveal;
    if (state.answers[i] === undefined) { state.answers[i] = -1; recordAttempt(state.quiz[i],-1,state.course); renderQuiz(); keepScroll(i); }
  });
  document.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => {
    const i = +b.dataset.reset; delete state.answers[i]; renderQuiz(); keepScroll(i);
  });
  startExamTimer();
}

function openLightbox(key){
  if (!FIGS[key]) return;
  const lb = document.createElement('div');
  lb.className = 'lightbox';
  lb.innerHTML = `<button class="lb-x" aria-label="إغلاق">✕</button><img src="${FIGS[key]}" alt="شكل">`;
  lb.onclick = () => lb.remove();
  document.body.appendChild(lb);
}
function wireZoom(){
  document.querySelectorAll('[data-zoom]').forEach(img => {
    img.onclick = e => { e.stopPropagation(); openLightbox(img.dataset.zoom); };
  });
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
    state.quiz.forEach((q,i)=>recordAttempt(q,state.answers[i]===undefined?-1:state.answers[i],state.course));
    state.examRecorded=true;
  }
  state.view='result';state.reviewed=true;
  const {ok,bad}=scoreNow(),total=state.quiz.length,pct=total?Math.round(ok/total*100):0;
  const best=store.get('qb.best',{});
  if(!state.isReview&&(!best[state.course.id]||pct>best[state.course.id])){
    best[state.course.id]=pct;store.set('qb.best',best);
  }
  render();window.scrollTo(0,0);
}

function renderResult(){
  saveSession();
  const {ok,bad} = scoreNow();
  const total = state.quiz.length;
  const pct = total? Math.round(ok/total*100) : 0;
  const color = pct>=80 ? 'var(--ok)' : pct>=50 ? 'var(--warn)' : 'var(--bad)';
  const msg = pct>=90 ? 'ممتاز جدًا! جاهز للفاينل 🎉' : pct>=75 ? 'نتيجة قوية، كمّل مراجعة الأخطاء 💪' : pct>=50 ? 'أساس جيد — راجع الأسئلة التي أخطأت فيها.' : 'محاولة أولى، ركّز على المراجعة ثم أعد المحاولة.';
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
    <h2 class="rtitle">${state.timeExpired?'انتهى وقت الامتحان':msg}</h2>
    <p class="rsub">${esc(state.course.title)}${state.timeExpired?' • تم تسليم الإجابات تلقائيًا':''}${skipped?` • ${skipped} سؤال بدون إجابة`:''}</p>
    <div class="rstats">
      <div class="rstat"><b style="color:var(--ok)">${ok}</b><span>صحيحة</span></div>
      <div class="rstat"><b style="color:var(--bad)">${bad}</b><span>خاطئة</span></div>
      <div class="rstat"><b>${total}</b><span>إجمالي</span></div>
    </div>
    <div class="actions">
      <button class="primary" id="againAll">إعادة كل الأسئلة</button>
      ${wrong.length?`<button class="ghost-btn" id="againWrong">إعادة الأخطاء فقط (${wrong.length})</button>`:''}
      <button class="ghost-btn" id="backCourse">${state.isReview?'العودة للرئيسية':'رجوع للمقرر'}</button>
    </div>
    ${wrong.length?`<div class="review"><h3>مراجعة الأخطاء</h3>${review}</div>`:''}
  </div>`;
  $('#againAll').onclick=()=>startQuiz(state.quiz.slice(),{review:state.isReview});
  if($('#againWrong'))$('#againWrong').onclick=()=>startQuiz(wrong.map(w=>w.q),{review:state.isReview});
  $('#backCourse').onclick=()=>state.isReview?goHome():openCourse(state.course.id);
}
