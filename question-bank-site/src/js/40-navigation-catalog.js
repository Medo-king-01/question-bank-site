/* Source module: 40-navigation-catalog
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional. */
/* ---------- sticky metrics (mobile layout follows the real bar heights) ---------- */
function syncBars(){
  const top = document.querySelector('.top'), qb = document.querySelector('.qbar');
  const r = document.documentElement.style;
  r.setProperty('--topH', (top ? top.getBoundingClientRect().height : 0) + 'px');
  r.setProperty('--qbarH', (qb ? qb.getBoundingClientRect().height : 0) + 'px');
}
window.addEventListener('resize', () => { syncBars(); });
window.addEventListener('orientationchange', () => setTimeout(syncBars, 120));
if (window.visualViewport) window.visualViewport.addEventListener('resize', syncBars);


/* ---------- theme ---------- */
const savedTheme = store.get('qb.theme', null);
if (savedTheme) document.documentElement.setAttribute('data-theme', savedTheme);
$('#logoIc').innerHTML = IC.logo;
$('#waIc').innerHTML = IC.wa;
$('#homeIc').innerHTML = IC.home;
$('#anIc').innerHTML = IC.chart;
function paintThemeBtn(){
  $('#themeBtn').innerHTML = document.documentElement.getAttribute('data-theme') === 'dark' ? IC.sun : IC.moon;
}
paintThemeBtn();
$('#themeBtn').onclick = () => {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
  store.set('qb.theme', dark ? 'light' : 'dark');
  paintThemeBtn();
};
$('#homeBtn').onclick = () => goHome();
$('#anBtn').onclick = () => { closeHistorySession(false); updateHistorySession(); dropSession(); stopExamTimer();
  state.view = 'analytics'; state.course = null; state.isReview = false;
  render(); window.scrollTo(0,0); };

/* ---------- navigation ---------- */
function goHome(){stopExamTimer();closeHistorySession(false);dropSession();state.view='home';state.course=null;state.isReview=false;state.searchQuery='';render();window.scrollTo(0,0);}
function openCourse(id){stopExamTimer();dropSession();state.view='course';state.isReview=false;
  /* The search scope is the course, so entering a different course must drop
     any previous query -- otherwise a term typed in one course would silently
     be re-run against another. */
  state.searchQuery='';
  state.course=DATA.find(c=>c.id===id);
  state.picked=state.course.sections.map(s=>s.id);render();window.scrollTo(0,0);}

/* ---------- render ---------- */
function render(){
  if (state.view === 'home') renderHome();
  else if (state.view === 'course') renderCourse();
  else if (state.view === 'quiz') renderQuiz();
  else if (state.view === 'result') renderResult();
  else if (state.view === 'analytics') renderAnalytics();
  syncBars();
}

function totalQ(c){ return c.sections.reduce((n,s)=>n+s.items.length,0); }

/* ------------------------------------------------------------------ *
 * Home dashboard facts
 *
 * Pure derivation from what already exists (computeAnalytics + the mastery
 * model). No new storage, no new tracking, no changed semantics: everything
 * here answers "what should the student do next?" from data the app already
 * keeps.
 * ------------------------------------------------------------------ */

/* Progress made today, for the welcome strip. Uses the same dayKey() the
 * analytics screen groups by, so the two can never disagree. */
function todayProgress(){
  const today = dayKey(Date.now());
  let answered = 0, correct = 0;
  for (const a of loadHistory().attempts){
    if (dayKey(a.t) !== today) continue;
    answered++;
    if (a.o === 'correct') correct++;
  }
  return { answered, correct };
}

/* A short, non-judgemental line about where the student stands. */
function nextStepLine(stats, mastery, reviewCount, best){
  if (!DATA.some(c=>totalQ(c))) return 'المقررات مرتبة حسب الشعبة، والاختبارات الجديدة ستُضاف قريبًا.';
  if (reviewCount) return `عندك ${reviewCount} سؤال مستحق للمراجعة — دي أفضل خطوة دلوقتي.`;
  const started = Object.keys(best).length;
  if (!stats.total) return 'لسه ما جاوبتش أي سؤال. ابدأ بمقرر واحد، والتصحيح هيجيلك فورًا.';
  if (started < DATA.length) return `خلصت ${stats.total} محاولة وجاوبت ${stats.uniqueCount} سؤال. باقي ${DATA.length - started} مقرر ما بدأتهاش.`;
  return `جاوبت ${stats.uniqueCount} سؤال من ${DATA.reduce((n,c)=>n+totalQ(c),0)}. كمّل مراجعتك وخلي الفترات تتباعد.`;
}

/* The course the student most recently worked on. */
function lastTouchedCourse(){
  const h = loadHistory();
  for (let i = h.attempts.length - 1; i >= 0; i--){
    const c = DATA.find(x => x.id === h.attempts[i].c);
    if (c) return c;
  }
  return null;
}

function renderHome(){
  const best = store.get('qb.best', {});
  const reviewCount = getReviewCount();
  const mastery = masterySummary(Date.now());
  const nextDue = nextDueIn();
  const stats = computeAnalytics();
  const today = todayProgress();
  const sess = loadSession();
  const resumable = validSession(sess);
  const savedSpecialty = store.get(SPECIALTY_KEY, null);
  const selectedSpecialty = Object.hasOwn(SPECIALTY_OPTIONS, savedSpecialty) ? savedSpecialty : null;
  const accent = lastTouchedCourse();
  const totalQuestions = DATA.reduce((n,c)=>n+totalQ(c),0);

  /* ---------- 1. welcome ---------- */
  const welcome = `
  <section class="hm-welcome">
    <div class="hm-welcome-copy">
      <p class="hm-eyebrow">بنك الأسئلة التفاعلي</p>
      <h1 class="hm-title">أهلًا بيك 👋</h1>
      <p class="hm-lede">${esc(nextStepLine(stats, mastery, reviewCount, best))}</p>
      <div class="hm-facts">
        <div class="hm-fact">
          <b>${DATA.length}</b><span>مقررات</span>
        </div>
        <div class="hm-fact">
          <b>${today.answered}</b><span>${today.answered ? `محاولة النهاردة · ${today.correct} صح` : 'محاولة النهاردة'}</span>
        </div>
      </div>
    </div>
  </section>`;

  /* ---------- 2. resume ---------- */
  const done = sess ? Object.keys(sess.answers||{}).length : 0;
  const resumeCount = sess && Array.isArray(sess.quiz) ? sess.quiz.length : 0;
  const resume = resumable ? `
  <section class="hm-resume" aria-label="استكمال الجلسة السابقة">
    <div class="hm-resume-ic" aria-hidden="true">${IC.bolt}</div>
    <div class="hm-resume-body">
      <p class="hm-resume-kicker">${sess.isReview ? 'مراجعة الأخطاء' : 'جلسة لم تكملها'}</p>
      <b class="hm-resume-title">${sess.isReview ? 'مراجعة لم تكتمل' : esc(DATA.find(c=>c.id===sess.courseId)?.title || 'جلسة سابقة')}</b>
      <p class="hm-resume-meta">${done
        ? `جاوبت ${done} من ${resumeCount} سؤال`
        : `لسه ما جاوبتش — ${resumeCount} سؤال مستنيينك`}</p>
      <div class="hm-resume-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${resumeCount}"
           aria-valuenow="${done}" aria-label="التقدم في الجلسة">
        <i style="width:${resumeCount ? Math.round(done/resumeCount*100) : 0}%"></i>
      </div>
    </div>
    <div class="hm-resume-acts">
      <button class="primary" id="resumeBtn">استكمال</button>
      <button class="ghost-btn" id="dropBtn">حذف</button>
    </div>
  </section>` : '';

  /* ---------- 3. progress summary ---------- */
  const started = Object.keys(best).length;
  const avgBest = started
    ? Math.round(Object.values(best).reduce((n,v)=>n+v,0)/started) : 0;
  const streak = stats.streak && stats.streak.current ? stats.streak.current : 0;
  const progress = `
  <section class="hm-progress" aria-label="ملخص تقدمك">
    <div class="hm-stat">
      <b class="hm-stat-n">${stats.accuracy}%</b>
      <span class="hm-stat-k">دقة الإجابات</span>
      <span class="hm-stat-sub">${stats.total ? `${stats.correct} صح من ${stats.total}` : 'لسه ما فيش محاولات'}</span>
    </div>
    <div class="hm-stat">
      <b class="hm-stat-n">${stats.uniqueCount}</b>
      <span class="hm-stat-k">سؤال مختلف</span>
      <span class="hm-stat-sub">${totalQuestions ? `من ${totalQuestions} سؤال في البنك` : 'الاختبارات الجديدة بانتظار الإضافة'}</span>
    </div>
    <div class="hm-stat">
      <b class="hm-stat-n">${started}/${DATA.length}</b>
      <span class="hm-stat-k">مقررات بدأتها</span>
      <span class="hm-stat-sub">${started ? `متوسط أفضل نتيجة ${avgBest}%` : 'ابدأ الأول'}</span>
    </div>
    <div class="hm-stat">
      <b class="hm-stat-n">${mastery.mastered}</b>
      <span class="hm-stat-k">سؤال متقن</span>
      <span class="hm-stat-sub">${mastery.tracked ? `من ${mastery.tracked} في نظام المراجعة` : 'بعد أول حل بيتسجل'}</span>
    </div>
    ${streak ? `<div class="hm-streak" title="أيام متتالية بحل أسئلة">${IC.bolt}<b>${streak}</b><span>يوم متصل</span></div>` : ''}
  </section>`;

  /* ---------- 4. smart review ---------- */
  const reviewPanel = `
  <section class="hm-review ${reviewCount ? 'is-due' : ''}">
    <div class="hm-review-head">
      <div class="hm-review-ic" aria-hidden="true">${reviewCount ? IC.bolt : IC.exam}</div>
      <div class="hm-review-copy">
        <b class="hm-review-title">المراجعة الذكية</b>
        <p class="hm-review-sub">${reviewCount
          ? `<b class="hm-due-n">${reviewCount}</b> سؤال مستحق للمراجعة الآن — مرتبة بالأقدم أولًا.`
          : mastery.tracked
            ? `مفيش مستحق دلوقتي${nextDue ? ` — أقرب سؤال بعد ${nextDue}` : ''}.`
            : 'أول ما تحل سؤال بيتسجل تلقائيًا في نظام المراجعة، وبيرجع لك في الوقت المناسب.'}</p>
      </div>
      <button class="primary hm-review-btn" id="reviewBtn" ${reviewCount?'':'disabled'}>${reviewCount ? `ابدأ المراجعة (${reviewCount})` : 'المراجعة غير متاحة'}</button>
    </div>
    ${mastery.tracked ? masteryBars(mastery) : ''}
  </section>`;

  /* ---------- 5. courses ---------- */
  const cards = Object.create(null);
  DATA.forEach(c => {
    const mcqN = c.sections.filter(s=>s.type==='mcq').reduce((n,s)=>n+s.items.length,0);
    const tfN = c.sections.filter(s=>s.type==='tf').reduce((n,s)=>n+s.items.length,0);
    const b = best[c.id];
    const bc = stats.byCourse[c.id];
    const acc = bc && bc.total ? Math.round(bc.correct/bc.total*100) : null;
    cards[c.id] = `
    <div class="course-card" style="--c:${esc(c.color)}" data-course="${esc(c.id)}"
         role="button" tabindex="0" aria-label="فتح مقرر ${esc(c.title)} — ${totalQ(c)} سؤال">
      <div class="cc-head">
        <div class="cc-emoji">${EMO[c.id] || IC.book}</div>
        <div>
          <div class="cc-title">${esc(c.title)}</div>
          <div class="cc-meta">${totalQ(c)
            ? [
                `${totalQ(c)} سؤال`,
                mcqN ? `${mcqN} اختيار من متعدد` : '',
                tfN ? `${tfN} صح/خطأ` : ''
              ].filter(Boolean).map(t=>`<span class="ccm">${t}</span>`).join('<span class="ccm sep">•</span>')
            : '<span class="ccm">بانتظار إضافة الاختبارات الجديدة</span>'}</div>
        </div>
      </div>
      ${acc !== null && totalQ(c) ? `<div class="cc-acc" role="img" aria-label="دقة إجاباتك ${acc}%"><i style="width:${acc}%"></i></div>` : ''}
      <div class="cc-foot">
        <span class="cc-stats">
          ${totalQ(c)
            ? `${b ? `<span class="badge ${b>=70?'ok':''}">أفضل نتيجة: ${b}%</span>` : `<span class="badge">لم تبدأ بعد</span>`}${acc !== null ? `<span class="cc-acc-t">دقة ${acc}%</span>` : ''}`
            : '<span class="badge">قريبًا</span>'}
        </span>
        <span class="go">${totalQ(c) ? 'ابدأ الحل ←' : 'عرض المقرر ←'}</span>
      </div>
    </div>`;
  });

  const courseGroups = selectedSpecialty ? [
    {
      title: 'المقررات المشتركة',
      description: 'مقررات أساسية مشتركة بين الشعبتين.',
      ids: ['macro', 'invest'],
    },
    {
      title: 'المقررات الاختيارية المشتركة',
      description: 'مقررات اختيارية متاحة لطلاب كلتا الشعبتين.',
      ids: ['gov', 'ins'],
    },
    {
      title: `مقررات تخصص ${SPECIALTY_OPTIONS[selectedSpecialty].label}`,
      description: `مقررات خاصة بشعبة ${SPECIALTY_OPTIONS[selectedSpecialty].label}.`,
      ids: SPECIALTY_OPTIONS[selectedSpecialty].courses,
    },
  ] : [];
  const groupedCourses = courseGroups.map(group => {
    const groupCards = group.ids.map(id=>cards[id]).filter(Boolean).join('');
    if (!groupCards) return '';
    return `
      <section class="hm-course-group" aria-label="${esc(group.title)}">
        <div class="hm-section-head">
          <h2 class="hm-h2">${esc(group.title)}</h2>
          <p class="hm-h2-sub">${esc(group.description)}</p>
        </div>
        <div class="grid">${groupCards}</div>
      </section>`;
  }).join('');

  const specialtyPicker = `
    <section class="hm-specialty-picker" aria-labelledby="specialtyPickerTitle">
      <h2 id="specialtyPickerTitle">اختر شعبتك لعرض مقرراتك</h2>
      <p>ستظهر لك المقررات المشتركة والاختيارية، بالإضافة إلى مقررات تخصصك فقط. يمكنك تغيير اختيارك لاحقًا.</p>
      <div class="hm-specialty-options" role="group" aria-label="الشعب المتاحة">
        ${Object.entries(SPECIALTY_OPTIONS).map(([id, option], index) => `
          <button class="hm-specialty-choice" type="button" data-specialty="${id}">
            <span class="hm-specialty-choice-no" aria-hidden="true">0${index+1}</span>
            <span class="hm-specialty-choice-copy">
              <small>الشعبة</small><strong>${esc(option.label)}</strong>
              <span>المشتركة والاختيارية + مقررات تخصصك</span>
            </span>
            <span class="hm-specialty-arrow" aria-hidden="true">←</span>
          </button>`).join('')}
      </div>
    </section>`;
  const specialtySwitch = selectedSpecialty ? `
    <div class="hm-specialty-switch">
      <div class="hm-specialty-current"><small>الشعبة المختارة</small>${esc(SPECIALTY_OPTIONS[selectedSpecialty].label)}</div>
      <button class="ghost-btn" id="changeSpecialty" type="button">تغيير التخصص</button>
    </div>` : '';
  const catalog = selectedSpecialty ? `${specialtySwitch}${groupedCourses}` : specialtyPicker;

  app.innerHTML = selectedSpecialty ? `
    ${welcome}
    ${resume}
    ${progress}
    ${reviewPanel}
    ${catalog}` : `${welcome}${catalog}`;

  document.querySelectorAll('[data-specialty]').forEach(button => {
    button.onclick = () => {
      store.set(SPECIALTY_KEY, button.dataset.specialty);
      renderHome();
    };
  });
  if ($('#changeSpecialty')) $('#changeSpecialty').onclick = () => {
    store.set(SPECIALTY_KEY, null);
    renderHome();
  };
  if ($('#reviewBtn')) $('#reviewBtn').onclick = startReview;
  if ($('#resumeBtn')) $('#resumeBtn').onclick = resumeSession;
  if ($('#dropBtn')) $('#dropBtn').onclick = () => { dropSession(); renderHome(); };
  document.querySelectorAll('[data-course]').forEach(card => {
    card.onclick = () => openCourse(card.dataset.course);
    /* A div with a click handler is invisible to the keyboard; these cards are
       the primary way into the app, so they must answer Enter and Space. */
    card.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        openCourse(card.dataset.course);
      }
    };
  });
}

function renderCourse(){
  const c = state.course;
  const best = store.get('qb.best', {})[c.id];
  const nSel = state.picked.reduce((n,id)=>n + (c.sections.find(s=>s.id===id)?.items.length||0), 0);
  if (!totalQ(c)) {
    app.innerHTML = `
      <section class="hm-empty-bank">
        <button class="icon-btn ghost" onclick="goHome()">→ كل المقررات</button>
        <h1 style="font-size:26px;margin:24px 0 8px">${esc(c.title)}</h1>
        <p>لم تُضف أسئلة هذا المقرر بعد. سيظهر المحتوى هنا فور إضافته.</p>
      </section>`;
    return;
  }
  app.innerHTML = `
  <div style="padding-top:22px">
    <button class="icon-btn ghost" onclick="goHome()">→ كل المقررات</button>
    <h1 style="font-size:26px;margin:16px 0 4px;display:flex;align-items:center;gap:10px"><span style="color:${c.color};display:inline-flex">${EMO[c.id]||''}</span>${esc(c.title)}</h1>
    <p style="color:var(--ink-soft);margin:0 0 4px">${totalQ(c)} سؤال في ${c.sections.length} أقسام${best?` • أفضل نتيجة سابقة: <b>${best}%</b>`:''}</p>
  </div>
  <div class="setup">
    <h2>جهّز جلستك</h2>
    <div class="sub">اختر الأقسام وطريقة الحل ثم ابدأ.</div>

    <div class="label" style="margin-top:0">ابحث داخل المقرر</div>
    <div class="qsearch">
      <span class="qsearch-ic" aria-hidden="true">${IC.search}</span>
      <input type="search" id="courseSearch" value="${esc(state.searchQuery)}"
             placeholder="اكتب كلمة من نص السؤال أو الشرح…"
             aria-label="بحث داخل ${esc(c.title)} فقط" autocomplete="off"
             enterkeyhint="search">
      ${state.searchQuery ? `<button class="qsearch-x" id="clearSearch" aria-label="مسح البحث">✕</button>` : ''}
    </div>
    <div id="searchResults" role="region" aria-live="polite" aria-label="نتائج البحث"></div>

    <div class="label">الأقسام</div>
    <div class="seg" id="secSeg">
      ${c.sections.map(s=>`<button data-id="${esc(s.id)}" class="${state.picked.includes(s.id)?'sel':''}">${esc(s.title)} (${s.items.length})</button>`).join('')}
      <button id="allSecs" class="${state.picked.length===c.sections.length?'sel':''}">كل الأقسام</button>
    </div>

    <div class="label">طريقة الحل</div>
    <div class="modecards" id="modeCards">
      <div class="modecard ${state.mode==='study'?'sel':''}" data-mode="study">
        <div class="mi" style="color:var(--accent);display:inline-flex">${IC.bolt}</div>
        <div><b>وضع التدريب</b><span>تصحيح فوري لكل سؤال مع إظهار الإجابة الصحيحة، وتقدر تشوف الشرح لحظة الاختيار.</span></div>
      </div>
      <div class="modecard ${state.mode==='exam'?'sel':''}" data-mode="exam">
        <div class="mi" style="color:var(--accent);display:inline-flex">${IC.exam}</div>
        <div><b>وضع الامتحان</b><span>سؤال واحد في كل صفحة، بدون إظهار الإجابة، وفي النهاية تحصل على الدرجة ومراجعة الأخطاء.</span></div>
      </div>
    </div>

    <div class="label">خيارات</div>
    <label class="switch"><input type="checkbox" id="shuffleChk" ${state.shuffle?'checked':''}><span class="track"></span> ترتيب عشوائي للأسئلة</label>

    <div class="exam-settings" id="examSettings" style="${state.mode==='exam'?'':'display:none'}">
      <div class="exam-setting">
        <label for="examCount">عدد أسئلة الامتحان</label>
        <select id="examCount">
          <option value="all" ${state.examCount==='all'?'selected':''}>كل الأسئلة (${nSel})</option>
          ${[10,20,30,50,100].map(n=>`<option value="${n}" ${state.examCount===String(n)?'selected':''}>${n} سؤال</option>`).join('')}
        </select>
      </div>
      <label class="switch"><input type="checkbox" id="timerChk" ${state.timerEnabled?'checked':''}><span class="track"></span>تفعيل مؤقت الامتحان</label>
      <div class="exam-setting" id="timerDuration">
        <label for="timerMinutes">مدة الامتحان بالدقائق</label>
        <input type="number" id="timerMinutes" min="1" max="180" value="${state.timerMinutes}" ${state.timerEnabled?'':'disabled'}>
      </div>
    </div>

    <div class="row" style="margin-top:22px">
      <button class="primary" id="startBtn" ${nSel?'':'disabled'}>ابدأ الحل (${state.mode==='exam' && state.examCount!=='all'?Math.min(Number(state.examCount),nSel):nSel} سؤال)</button>
      ${best?`<span style="color:var(--ink-soft);font-size:13.5px">أفضل نتيجة: ${best}%</span>`:''}
    </div>
  </div>`;

  const searchInput = $('#courseSearch');
  if (searchInput){
    searchInput.oninput = e => {
      state.searchQuery = e.target.value;
      paintSearchResults(c, state.searchQuery);
      syncClearButton();
    };
    searchInput.onkeydown = e => { if (e.key === 'Escape'){ state.searchQuery=''; renderCourse(); } };
    if (state.searchQuery) paintSearchResults(c, state.searchQuery);
  }
  if ($('#clearSearch')) $('#clearSearch').onclick = () => { state.searchQuery=''; renderCourse(); };

  $('#secSeg').onclick = e => {
    const b = e.target.closest('button'); if(!b) return;
    if (b.id === 'allSecs'){ state.picked = c.sections.map(s=>s.id); renderCourse(); return; }
    const id = b.dataset.id;
    state.picked = state.picked.includes(id) ? state.picked.filter(x=>x!==id) : [...state.picked, id];
    renderCourse();
  };
  $('#modeCards').onclick = e => {
    const m = e.target.closest('.modecard'); if(!m) return;
    state.mode = m.dataset.mode; renderCourse();
  };
  $('#shuffleChk').onchange = e => { state.shuffle = e.target.checked; };
  const updateStartLabel=()=>{
    const count=state.mode==='exam'&&state.examCount!=='all'?Math.min(Number(state.examCount),nSel):nSel;
    $('#startBtn').textContent=`ابدأ الحل (${count} سؤال)`;
  };
  $('#examCount').onchange=e=>{state.examCount=e.target.value;saveExamPrefs();updateStartLabel();};
  $('#timerChk').onchange=e=>{state.timerEnabled=e.target.checked;$('#timerMinutes').disabled=!state.timerEnabled;saveExamPrefs();};
  $('#timerMinutes').onchange=e=>{state.timerMinutes=Math.min(180,Math.max(1,Number(e.target.value)||30));e.target.value=state.timerMinutes;saveExamPrefs();};
  $('#startBtn').onclick = () => startQuiz();
}

/* The ✕ button is rendered by the template only when a query exists, so it has
   to be added and removed as the field goes from empty to non-empty. */
function syncClearButton(){
  const wrap = document.querySelector('.qsearch');
  if (!wrap) return;
  const existing = document.getElementById('clearSearch');
  const hasText = !!state.searchQuery;
  if (hasText && !existing){
    const btn = document.createElement('button');
    btn.className = 'qsearch-x';
    btn.id = 'clearSearch';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'مسح البحث');
    btn.textContent = '✕';
    btn.onclick = () => { state.searchQuery = ''; renderCourse(); };
    wrap.appendChild(btn);
  } else if (!hasText && existing){
    existing.remove();
  }
}

/* Paint the search results panel. Called on every keystroke, so it must stay
   cheap: searchCourse() is a plain linear scan over one course (~120 items). */
function paintSearchResults(course, query){
  const box = $('#searchResults');
  if (!box) return;
  const q = (query || '').trim();
  if (!q){ box.innerHTML = ''; return; }

  const started = performance.now();
  const hits = searchCourse(course, q);
  const elapsed = Math.round(performance.now() - started);
  const total = course.sections.reduce((n, sec) => n + sec.items.length, 0);

  if (!hits.length){
    box.innerHTML = `<div class="srch-empty">
      <b>مفيش نتائج لـ «${esc(q)}»</b>
      <span>جرّب كلمة أقصر أو كلمة من الشرح. البحث داخل ${esc(course.title)} فقط (${total} سؤال).</span>
    </div>`;
    return;
  }

  const MAX_SHOWN = 25;
  const shown = hits.slice(0, MAX_SHOWN);
  const rows = shown.map(({item, section}) => `
    <div class="srch-item" data-search-id="${esc(item.id)}">
      <div class="srch-q">${esc(item.q)}</div>
      <div class="srch-meta">
        <span class="srch-sec">${esc(section.title)}</span>
        <span class="srch-type">${item.secType === 'tf' ? 'صح/خطأ' : 'اختيار من متعدد'}</span>
        ${item.note ? '<span class="srch-note-flag">فيه شرح</span>' : ''}
      </div>
      <div class="srch-ans"><b>الإجابة:</b> ${esc(item.opts[item.ans])}</div>
      ${item.note ? `<div class="srch-note">${esc(item.note)}</div>` : ''}
    </div>`).join('');

  box.innerHTML = `
    <div class="srch-head">
      <b>${hits.length} نتيجة</b> من ${total} سؤال في ${esc(course.title)}
      ${hits.length > MAX_SHOWN ? `<span class="srch-cap">— أول ${MAX_SHOWN} بس</span>` : ''}
      <span class="srch-time">${elapsed} ms</span>
    </div>
    <div class="srch-list">${rows}</div>
    ${hits.length > 1 ? `<button class="primary" id="practiseResults" style="margin-top:12px;padding:11px 18px;font-size:14px">تدرّب على النتائج (${Math.min(hits.length, MAX_SHOWN)})</button>` : ''}`;

  const practise = $('#practiseResults');
  if (practise) practise.onclick = () => {
    const pool = hits.slice(0, MAX_SHOWN).map(({item, section}) => ({
      ...item, sec: section.title, secType: section.type,
    }));
    stopExamTimer(); dropSession();
    state.searchQuery = '';
    state.course = {id:'__search', title:'نتائج البحث', color:'var(--accent)', sections:[]};
    state.isReview = false;
    startQuiz(pool, {label: 'نتائج البحث'});
  };
}
