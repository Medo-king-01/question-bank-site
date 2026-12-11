/* Source module: 60-analytics-ui
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional. */
/* ---------- analytics view ---------- */
const AN_TABS = [
  {id:'overview', label:'نظرة عامة'},
  {id:'courses', label:'المقررات'},
  {id:'weak', label:'نقاط الضعف'},
  {id:'sessions', label:'المحاولات'},
];

function renderAnalytics(){
  const st = computeAnalytics();
  const active = state.anTab || 'overview';
  /* Mastery records can exist while the attempt history is empty (e.g. a
     migrated legacy review log, or history trimmed by age). Neither store is
     the single source of truth, so the screen must consider both. */
  const mastery = masterySummary(Date.now());
  const hasData = st.total > 0 || mastery.tracked > 0;

  const hasQuestions = DATA.some(c=>totalQ(c)>0);
  const header = `
    <header class="an-page-head">
      <button class="icon-btn ghost" id="anBack">→ الرئيسية</button>
      <p class="an-kicker">متابعة التقدم</p>
      <h1 tabindex="-1">تحليلات الأداء</h1>
      <p class="an-page-desc">
        ${hasData
          ? (st.total
              ? `ملخّص ${st.total.toLocaleString('ar-EG')} محاولة على ${st.uniqueCount.toLocaleString('ar-EG')} سؤال من ${Object.keys(st.byCourse).filter(k=>k!=='unknown').length} مقررات.`
              : `${mastery.tracked.toLocaleString('ar-EG')} سؤال متتبَّع في نظام المراجعة.`)
          : hasQuestions
            ? 'بعد بدء الحل ستظهر إحصاءاتك وتقدمك هنا.'
            : 'سيظهر سجل الأداء هنا بعد إضافة الاختبارات وبدء الحل.'}
      </p>
    </header>`;

  const tabs = hasData ? `<div class="tabs" role="tablist" aria-label="أقسام التحليلات">${
    AN_TABS.map(t => `<button type="button" role="tab" id="anTab-${t.id}" aria-controls="anBody"
      aria-selected="${t.id === active}" tabindex="${t.id === active ? '0' : '-1'}" data-antab="${t.id}"
      class="${t.id === active ? 'sel' : ''}">${t.label}</button>`).join('')}</div>` : '';

  if (!hasData) {
    app.innerHTML = `${header}${tabs}
      <div class="an-panel"><div class="an-empty">
        <div class="an-empty-mark" aria-hidden="true">${IC.chart}</div>
        <b>${hasQuestions ? 'ابدأ أول جلسة لك' : 'الاختبارات غير متاحة حاليًا'}</b>
        <span>${hasQuestions
          ? 'ستظهر هنا نتائجك، ومستوى تقدمك، والأسئلة التي تحتاج إلى مراجعة.'
          : 'المقررات جاهزة، وستظهر التحليلات بعد إضافة الأسئلة الجديدة وحلها.'}</span>
        <button class="primary" id="anStart" style="margin-top:18px">${hasQuestions ? 'ابدأ الحل' : 'عرض المقررات'}</button>
      </div></div>`;
    $('#anBack').onclick = goHome;
    if ($('#anStart')) $('#anStart').onclick = goHome;
    wireAnTabs();
    return;
  }

  let body = '';
  if (active === 'overview') body = analyticsOverview(st);
  else if (active === 'courses') body = analyticsCourses(st);
  else if (active === 'weak') body = analyticsWeak(st);
  else body = analyticsSessions(st);

  app.innerHTML = `${header}${tabs}<div id="anBody" role="tabpanel" aria-labelledby="anTab-${active}" tabindex="0">${body}</div>`;
  $('#anBack').onclick = goHome;
  wireAnTabs();
  wireAnActions();
}

function wireAnTabs(){
  const buttons = [...document.querySelectorAll('[data-antab]')];
  const activate = button => {
    state.anTab = button.dataset.antab;
    renderAnalytics();window.scrollTo(0,0);
    focusWithoutScroll($(`[data-antab="${state.anTab}"]`));
  };
  buttons.forEach((b, index) => {
    b.onclick = () => activate(b);
    b.onkeydown = event => {
      let next = null;
      /* Visual order is RTL: Left advances through the strip, Right goes back. */
      if (event.key === 'ArrowLeft') next = (index + 1) % buttons.length;
      else if (event.key === 'ArrowRight') next = (index - 1 + buttons.length) % buttons.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      if (next === null) return;
      event.preventDefault();activate(buttons[next]);
    };
  });
}
function wireAnActions(){
  const start = $('#anPracticeWeak');
  if (start) start.onclick = () => {
    const st = computeAnalytics();
    const weakIds = new Set(weakSections(st).slice(0, 5).map(w => w.courseId + '/' + w.sectionId));
    const pool = [];
    DATA.forEach(c => c.sections.forEach(sec => {
      if (!weakIds.has(c.id + '/' + sec.id)) return;
      sec.items.forEach(it => pool.push({...it, sec: sec.title, secType: sec.type}));
    }));
    if (!pool.length) return;
    state.mode = 'study'; state.isReview = false; state.originCourseId = null;
    state.course = {id:'__weak', title:'نقاط الضعف', color:'var(--accent)', sections:[]};
    startQuiz(pool, {label:'نقاط الضعف'});
  };
  const unpractised = $('#anPracticeNew');
  if (unpractised) unpractised.onclick = () => {
    const pool = unansweredQuestions().slice(0, 100);
    if (!pool.length) return;
    state.mode = 'study'; state.isReview = false; state.originCourseId = null;
    state.course = {id:'__new', title:'أسئلة جديدة', color:'var(--accent)', sections:[]};
    startQuiz(pool, {label:'أسئلة جديدة'});
  };
}

function analyticsOverview(st){
  const pctBar = (pct, color) =>
    `<div class="an-bar"><span class="lbl"></span><span class="val">${pct}%</span>
       <div class="track"><i style="width:${pct}%;background:${color}"></i></div></div>`;

  const days = recentDays(14);
  const maxDay = Math.max(1, ...days.map(d => (st.byDay[d]?.total) || 0));
  const chart = days.map(d => {
    const row = st.byDay[d] || {total:0, correct:0};
    const h = Math.round(row.total / maxDay * 100);
    const okH = row.total ? Math.round(row.correct / row.total * 100) : 0;
    const [, mm, dd] = d.split('-');
    return `<div class="an-day" title="${d}: ${row.total} محاولة، ${row.correct} صحيحة">
      <span class="n">${row.total || ''}</span>
      <div class="col" style="height:${Math.max(h, 3)}%"><i style="height:${okH}%"></i></div>
      <span class="d">${dd}/${mm}</span>
    </div>`;
  }).join('');

  const activeDays = Object.keys(st.byDay).length;
  return `
    <div class="an-grid">
      <div class="an-card accent"><b>${st.total.toLocaleString('ar-EG')}</b><span>إجمالي المحاولات</span></div>
      <div class="an-card ok"><b>${st.accuracy}%</b><span>نسبة الإجابات الصحيحة</span></div>
      <div class="an-card"><b>${st.uniqueCount.toLocaleString('ar-EG')}</b><span>سؤال مختلف</span></div>
      <div class="an-card"><b>${st.streak?.current || 0}</b><span>أيام متتالية</span></div>
    </div>

    <div class="an-panel">
      <h3>آخر 14 يوم</h3>
      <p class="hint">العمود = عدد المحاولات، والجزء الأخضر = الإجابات الصحيحة. (${activeDays} يوم نشاط مسجّل)</p>
      <div class="an-days">${chart}</div>
    </div>

    <div class="an-panel">
      <h3>توزيع الإجابات</h3>
      <p class="hint">كل محاولة مسجّلة، بما فيها كشف الإجابة والأسئلة المتروكة بلا إجابة في الامتحان.</p>
      <div class="an-bar"><span class="lbl">صحيحة</span><span class="val">${st.correct}</span>
        <div class="track"><i style="width:${Math.round(st.correct/Math.max(1,st.total)*100)}%;background:var(--ok)"></i></div></div>
      <div class="an-bar"><span class="lbl">خاطئة</span><span class="val">${st.wrong}</span>
        <div class="track"><i style="width:${Math.round(st.wrong/Math.max(1,st.total)*100)}%;background:var(--bad)"></i></div></div>
      <div class="an-bar"><span class="lbl">تم إظهار الإجابة</span><span class="val">${st.revealed}</span>
        <div class="track"><i style="width:${Math.round(st.revealed/Math.max(1,st.total)*100)}%;background:var(--warn)"></i></div></div>
      <div class="an-bar"><span class="lbl">بدون إجابة في الامتحان</span><span class="val">${st.skipped}</span>
        <div class="track"><i style="width:${Math.round(st.skipped/Math.max(1,st.total)*100)}%;background:var(--ink-soft)"></i></div></div>
    </div>

    ${unansweredCountPanel()}
  `;
}

function unansweredCountPanel(){
  const remaining = unansweredQuestions().length;
  if (!remaining) return '';
  return `<div class="an-panel">
    <h3>أسئلة لم تجرّبها بعد</h3>
    <p class="hint">${remaining.toLocaleString('ar-EG')} سؤال من إجمالي ${DATA.reduce((n,c)=>n+c.sections.reduce((m,s)=>m+s.items.length,0),0).toLocaleString('ar-EG')} لم تُحل بعد.</p>
    <button class="primary" id="anPracticeNew" style="padding:11px 18px;font-size:14px">حل 100 سؤال جديد</button>
  </div>`;
}

function analyticsCourses(st){
  const rows = DATA.map(c => {
    const b = st.byCourse[c.id] || {total:0, correct:0};
    return {course:c, ...b, accuracy: b.total ? Math.round(b.correct/b.total*100) : null};
  }).filter(r => r.total > 0)
    .sort((a, b) => b.accuracy - a.accuracy);

  if (!rows.length) return '<div class="an-panel"><div class="an-empty">لا توجد محاولات في أي مقرر بعد.</div></div>';

  const bars = rows.map(r => {
    const color = r.accuracy >= 70 ? 'var(--ok)' : r.accuracy >= 50 ? 'var(--warn)' : 'var(--bad)';
    return `<div class="an-bar">
      <span class="lbl">${esc(r.course.title)}</span>
      <span class="val">${r.correct}/${r.total} · ${r.accuracy}%</span>
      <div class="track"><i style="width:${r.accuracy}%;background:${color}"></i></div>
    </div>`;
  }).join('');

  const sections = Object.entries(st.bySection)
    .map(([key, b]) => {
      const [courseId, sectionId] = key.split('/');
      const meta = sectionMeta(courseId, sectionId);
      return {title: meta.sectionTitle, course: meta.courseTitle, ...b, accuracy: accuracyOf(b)};
    })
    .sort((a, b) => b.accuracy - a.accuracy || b.total - a.total);

  const secRows = sections.map(sec => `<div class="an-bar">
      <span class="lbl">${esc(sec.title)}</span>
      <span class="val">${sec.correct}/${sec.total} · ${sec.accuracy}%</span>
      <div class="track"><i style="width:${sec.accuracy}%;background:${sec.accuracy>=70?'var(--ok)':sec.accuracy>=50?'var(--warn)':'var(--bad)'}"></i></div>
    </div>`).join('');

  return `
    <div class="an-panel"><h3>الأداء لكل مقرر</h3>
      <p class="hint">مرتّبة من الأفضل إلى الأقل.</p>${bars}</div>
    <div class="an-panel"><h3>الأداء لكل قسم</h3>
      <p class="hint">${sections.length} قسم جرى عليه حل.</p>${secRows}</div>`;
}

/* Mastery distribution + the questions waiting for review. */
function masteryPanel(){
  const now = Date.now();
  const sum = masterySummary(now);
  if (!sum.tracked) return '';
  const labels = ['مبتدئ', 'يتحسن', 'جيد', 'متقن جزئيًا', 'متقن', 'مستقر'];
  const max = Math.max(1, ...sum.byLevel);
  const rows = sum.byLevel.map((n, i) => {
    const colour = i >= MASTERY_MASTERED ? 'var(--ok)' : i === 0 ? 'var(--bad)' : i <= 2 ? 'var(--warn)' : 'var(--accent)';
    return `<div class="lv-row">
      <span class="lv-lbl">${labels[i]}</span>
      <div class="lv-track"><i style="width:${Math.round(n/max*100)}%;background:${colour}"></i></div>
      <span class="lv-n">${n}</span>
    </div>`;
  }).join('');

  const upcoming = Object.entries(loadMastery().items)
    .filter(([id, r]) => (r.due || 0) > now && ITEMS[id])
    .sort((a, b) => a[1].due - b[1].due)
    .slice(0, 5)
    .map(([id, r]) => {
      const it = ITEMS[id];
      const days = daysUntil(r.due, now);
      return `<div class="sess">
        <div class="t"><b>${esc(it.courseTitle)}</b> <span>${esc(it.sectionTitle)} · المستوى ${r.level} من ${MASTERY_MAX_LEVEL}</span></div>
        <div class="p" style="color:var(--ink-soft)">${days ? days + ' يوم' : 'قريبًا'}</div>
      </div>`;
    }).join('');

  return `<div class="an-panel">
    <h3>نظام المراجعة الذكية</h3>
    <p class="hint">${sum.tracked} سؤال متتبَّع · ${sum.due} مستحق الآن · ${sum.mastered} مستقر (يرجع كل 28 يومًا)</p>
    <div class="lv-wrap" style="margin-top:6px;padding-top:0;border-top:0">${rows}</div>
    ${upcoming ? `<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line)">
      <div class="lv-head">أقرب أسئلة في الانتظار</div>${upcoming}</div>` : ''}
  </div>`;
}

function analyticsWeak(st){
  const weak = weakSections(st).slice(0, 8);
  const hard = hardestQuestions(8);
  const strong = Object.entries(st.bySection)
    .map(([k, b]) => { const [c, s2] = k.split('/'); const m = sectionMeta(c, s2);
      return {title:m.sectionTitle, course:m.courseTitle, ...b, accuracy: accuracyOf(b)}; })
    .filter(x => x.total >= 3).sort((a, b) => b.accuracy - a.accuracy).slice(0, 5);

  if (!weak.length && !hard.length) {
    return `<div class="an-panel"><div class="an-empty">محتاج تحل أسئلة أكتر عشان نحدد نقاط ضعفك بدقة.<br>الحد الأدنى 3 محاولات في القسم.</div></div>${masteryPanel()}`;
  }

  return `
    ${weak.length ? `<div class="an-panel">
      <h3>أضعف الأقسام</h3>
      <p class="hint">أقل نسبة إجابات صحيحة (3 محاولات على الأقل).</p>
      ${weak.map((w, i) => `<div class="wk">
        <div class="n">${i+1}</div>
        <div class="t"><b>${esc(w.title)}</b><span>${esc(w.course)} · ${w.total} محاولة</span></div>
        <div class="p" style="color:var(--bad)">${w.accuracy}%</div>
      </div>`).join('')}
      <button class="primary" id="anPracticeWeak" style="margin-top:14px;padding:11px 18px;font-size:14px">تدرّب على أضعف 5 أقسام</button>
    </div>` : ''}

    ${strong.length ? `<div class="an-panel">
      <h3>أقوى الأقسام</h3>
      <p class="hint">استمر — دي نقاط قوتك.</p>
      ${strong.map((w, i) => `<div class="wk">
        <div class="n" style="background:var(--ok-soft);color:var(--ok)">${i+1}</div>
        <div class="t"><b>${esc(w.title)}</b><span>${esc(w.course)} · ${w.total} محاولة</span></div>
        <div class="p" style="color:var(--ok)">${w.accuracy}%</div>
      </div>`).join('')}
    </div>` : ''}

    ${masteryPanel()}

    ${hard.length ? `<div class="an-panel">
      <h3>أسئلة تحتاج مراجعة</h3>
      <p class="hint">مرتّبة بعدد الأخطاء وكشف الإجابة وتركها بلا إجابة.</p>
      ${hard.map(r => `<div class="hard-q">
        <div class="hq">${esc(r.item.q)}</div>
        <div class="hm"><span>✕ ${r.wrong} خطأ</span><span>✓ ${r.correct} صحيح</span>
          ${r.revealed ? `<span>كشف الإجابة ${r.revealed}</span>` : ''}
          ${r.skipped ? `<span>بدون إجابة ${r.skipped}</span>` : ''}
          <span>${esc(r.item.courseTitle)}</span></div>
      </div>`).join('')}
    </div>` : ''}`;
}

function analyticsSessions(st){
  const h = loadHistory();
  const sessions = h.sessions.slice(-40).reverse();
  const finished = sessions.filter(s => s.finished);
  const avg = finished.length
    ? Math.round(finished.reduce((n, s) => n + (s.pct || 0), 0) / finished.length) : 0;

  if (!sessions.length) return '<div class="an-panel"><div class="an-empty">لا توجد جلسات مسجّلة بعد.</div></div>';

  const rows = sessions.map(s2 => {
    const when = new Date(s2.start);
    const date = when.toLocaleDateString('ar-EG', {day:'numeric', month:'short'});
    const time = when.toLocaleTimeString('ar-EG', {hour:'2-digit', minute:'2-digit'});
    const pct = s2.pct !== undefined ? s2.pct : (s2.total ? Math.round(s2.correct / s2.total * 100) : 0);
    const color = pct >= 70 ? 'var(--ok)' : pct >= 50 ? 'var(--warn)' : 'var(--bad)';
    const badge = s2.finished
      ? (s2.mode === 'exam' && s2.skipped ? ` · ${s2.skipped} بدون إجابة` : '')
      : ' · لم تُكمل';
    return `<div class="sess">
      <div class="t"><b>${esc(s2.courseTitle || '—')}${s2.isReview ? ' (مراجعة)' : ''}</b>
        <span>${date} · ${time} · ${s2.mode === 'exam' ? 'امتحان' : 'تدريب'}${badge}${s2.timedOut ? ' · انتهى الوقت' : ''}</span></div>
      <div class="p" style="color:${s2.finished ? color : 'var(--ink-soft)'}">${s2.finished ? pct + '%' : `<bdi dir="ltr">${s2.answered}/${s2.total}</bdi>`}</div>
    </div>`;
  }).join('');

  return `
    <div class="an-grid">
      <div class="an-card"><b>${sessions.length}</b><span>جلسة (آخر 40)</span></div>
      <div class="an-card"><b>${finished.length}</b><span>جلسة مكتملة</span></div>
      <div class="an-card accent"><b>${avg}%</b><span>متوسط المكتملة</span></div>
    </div>
    <div class="an-panel"><h3>آخر الجلسات</h3>
      <p class="hint">الجلسات غير المكتملة تظهر بنسبة الإنجاز بدلًا من الدرجة.</p>${rows}</div>`;
}
