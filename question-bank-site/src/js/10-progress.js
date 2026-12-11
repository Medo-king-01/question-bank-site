/* Source module: 10-progress
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional. */
/* ------------------------------------------------------------------ *
 * Attempt history
 *
 * Separate from the mistake log on purpose (see ROADMAP §3.3):
 *   - qb.review.v1  = "which questions still need revision" (small, pruned)
 *   - qb.history.v1 = "everything the student has ever answered" (audit trail)
 * The history is the source of truth for analytics. It is capped per session
 * and trimmed by age + count so localStorage cannot grow without bound.
 * ------------------------------------------------------------------ */
const HKEY = 'qb.history.v1';
const HISTORY_MAX_ENTRIES = 5000;      // hard cap on stored attempts
const HISTORY_MAX_AGE_DAYS = 400;      // older attempts are dropped
const SESSION_MAX_ATTEMPTS = 5000;     // safety valve for one giant session

function emptyHistory(){
  return {v:1, attempts:[], sessions:[], streak:{current:0,best:0,lastDay:null}};
}
function loadHistory(){
  const raw = store.get(HKEY, null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyHistory();
  if (!Array.isArray(raw.attempts)) raw.attempts = [];
  if (!Array.isArray(raw.sessions)) raw.sessions = [];
  /* Filter malformed records at the storage boundary so one damaged entry
     cannot poison totals (or crash the sessions tab) for every later visit. */
  raw.attempts = raw.attempts.filter(a => a && typeof a === 'object' && !Array.isArray(a)
    && typeof a.id === 'string' && a.id && Number.isFinite(a.t)
    && (a.o === 'correct' || a.o === 'wrong' || a.o === 'revealed' || a.o === 'skipped'));
  for (const a of raw.attempts){
    a.c = typeof a.c === 'string' ? a.c : '';
    a.s = typeof a.s === 'string' ? a.s : '';
    a.a = Number.isInteger(a.a) ? a.a : -1;
  }
  raw.sessions = raw.sessions.filter(s => s && typeof s === 'object' && !Array.isArray(s)
    && Number.isFinite(s.start));
  for (const s of raw.sessions){
    s.id = typeof s.id === 'string' ? s.id : '';
    s.courseId = typeof s.courseId === 'string' ? s.courseId : '';
    s.courseTitle = typeof s.courseTitle === 'string' ? s.courseTitle : '';
    for (const key of ['total','answered','correct','wrong','revealed'])
      s[key] = Number.isFinite(s[key]) ? Math.max(0, Math.floor(s[key])) : 0;
    s.skipped = Number.isFinite(s.skipped) ? Math.max(0, Math.floor(s.skipped))
      : (s.mode === 'exam' && s.finished ? Math.max(0, s.total - s.answered) : 0);
    if (s.pct !== undefined && (!Number.isFinite(s.pct) || s.pct < 0 || s.pct > 100)) delete s.pct;
  }
  if (!raw.streak || typeof raw.streak !== 'object' || Array.isArray(raw.streak))
    raw.streak = {current:0,best:0,lastDay:null};
  raw.streak.current = Number.isFinite(raw.streak.current) ? Math.max(0, Math.floor(raw.streak.current)) : 0;
  raw.streak.best = Number.isFinite(raw.streak.best) ? Math.max(0, Math.floor(raw.streak.best)) : 0;
  if (typeof raw.streak.lastDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.streak.lastDay))
    raw.streak.lastDay = null;
  return raw;
}
function saveHistory(h){ store.set(HKEY, h); }

function dayKey(ts){
  const d = new Date(ts);
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function dayDiff(a, b){
  /* whole days between two YYYY-MM-DD keys, ignoring time of day */
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  const ta = Date.UTC(pa[0], pa[1]-1, pa[2]), tb = Date.UTC(pb[0], pb[1]-1, pb[2]);
  return Math.round((tb - ta) / 86400000);
}

/* Answer codes: >= 0 is a chosen option, -1 is a study reveal, and -2 is an
   exam item submitted unanswered. The last two must never share an outcome. */
function appendHistoryAttempt(h, q, answer, course, now){
  const outcome = answer === -2 ? 'skipped' : answer === -1 ? 'revealed'
    : (answer === q.ans ? 'correct' : 'wrong');
  h.attempts.push({
    id: q.id,
    t: now,
    o: outcome,
    a: Number.isInteger(answer) ? answer : -1,
    c: q.courseId || course?.id || '',
    s: q.sectionId || '',
  });

  /* ---- streak: one increment per calendar day with activity ---- */
  const today = dayKey(now);
  const st = h.streak;
  if (st.lastDay !== today){
    st.current = st.lastDay && dayDiff(st.lastDay, today) === 1 ? (st.current || 0) + 1 : 1;
    st.lastDay = today;
    st.best = Math.max(st.best || 0, st.current);
  }
}
function recordHistoryAttempt(q, answer, course){
  if (!q || !q.id) return;
  const h = loadHistory();
  const now = Date.now();
  appendHistoryAttempt(h, q, answer, course, now);
  pruneHistory(h, now);
  saveHistory(h);
}

/* A "session" is one quiz run. Opened when a quiz starts, closed on finish. */
function openHistorySession(meta){
  const h = loadHistory();
  h.sessions.push(Object.assign({
    id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    start: Date.now(),
    end: null,
    mode: 'study',
    courseId: '',
    courseTitle: '',
    isReview: false,
    total: 0,
    answered: 0,
    correct: 0,
    wrong: 0,
    revealed: 0,
    skipped: 0,
    timedOut: false,
  }, meta));
  pruneHistory(h, Date.now());
  saveHistory(h);
  return h.sessions[h.sessions.length - 1].id;
}
function syncHistorySessionRecord(rec, finished = !!rec.finished){
  const total = state.quiz.length;
  let correct = 0, wrong = 0, revealed = 0, answered = 0;
  state.quiz.forEach((q, i) => {
    const a = state.answers[i];
    if (a === undefined) return;
    answered++;
    if (a === -1) revealed++;
    else if (a === q.ans) correct++;
    else wrong++;
  });
  rec.answered = answered; rec.correct = correct;
  rec.wrong = wrong; rec.revealed = revealed; rec.total = total;
  rec.skipped = finished && state.mode === 'exam' ? Math.max(0, total - answered) : 0;
}
function updateHistorySession(){
  if (!state.sessionId) return;
  const h = loadHistory();
  const rec = h.sessions.find(x => x.id === state.sessionId);
  if (!rec) return;
  syncHistorySessionRecord(rec);
  saveHistory(h);
}
function closeHistorySession(finished){
  if (!state.sessionId) return;
  const h = loadHistory();
  const rec = h.sessions.find(x => x.id === state.sessionId);
  if (!rec) return;
  /* Leaving a result screen is not abandoning a quiz: never reopen a record
     that finish() already closed. */
  if (!finished && rec.finished) return;
  syncHistorySessionRecord(rec, finished);
  rec.finished = !!finished;
  if (finished){
    rec.end = Date.now();
    rec.timedOut = !!state.timeExpired;
    rec.pct = rec.total ? Math.round(rec.correct / rec.total * 100) : 0;
  }
  saveHistory(h);
}

function pruneHistory(h, now){
  const cutoff = now - HISTORY_MAX_AGE_DAYS * 86400000;
  if (h.attempts.length > HISTORY_MAX_ENTRIES){
    h.attempts = h.attempts.slice(-HISTORY_MAX_ENTRIES);
  }
  if (h.sessions.length > 400) h.sessions = h.sessions.slice(-400);
  /* age trim is cheap enough to do inline: keep it O(n) with a single filter */
  if (h.attempts.length && h.attempts[0].t < cutoff){
    h.attempts = h.attempts.filter(a => a.t >= cutoff);
  }
}

const RKEY = 'qb.review.v1';   // legacy mistake log -- read-only, migrated on load
const MKEY = 'qb.mastery.v1';  // mastery model (replaces the legacy log)

/* ------------------------------------------------------------------ *
 * Spaced repetition / mastery model  (ROADMAP §3.1)
 *
 * Replaces the old "drop the question after two correct answers" rule with a
 * graded level per question. The level decides when the question is due again:
 *
 *   level 0  just missed ............ due immediately
 *   level 1  answered once ......... +1 day
 *   level 2  twice in a row ........ +3 days
 *   level 3  solid ................. +1 week
 *   level 4  stable ................ +2 weeks
 *   level 5+ mastered .............. +4 weeks (kept out of the queue)
 *
 * A wrong answer knocks the level back to 0, so a "mastered" question that
 * starts failing returns to practice immediately. Levels are deliberately
 * capped so no question can be parked forever on the strength of one good day.
 * ------------------------------------------------------------------ */
const MASTERY_INTERVALS = [0, 1, 3, 7, 14, 28];   // days, indexed by level
const MASTERY_MAX_LEVEL = MASTERY_INTERVALS.length - 1;
/* Level 5 means "stable", NOT "finished". A question at the top still comes
 * back every MASTERY_INTERVALS[5] days (28) — that is the whole point of the
 * schedule: memory needs refreshing even once it is solid. Only a question
 * that no longer exists in the bank leaves the queue. */
const MASTERY_STABLE = MASTERY_MAX_LEVEL;          // level 5 reached
const MASTERY_MASTERED = MASTERY_STABLE;           // kept for older call sites

function emptyMastery(){ return { v:1, items:{} }; }

function loadMastery(){
  const raw = store.get(MKEY, null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return migrateLegacyReview();
  if (!raw.items || typeof raw.items !== 'object' || Array.isArray(raw.items)) raw.items = {};
  for (const [id, rec] of Object.entries(raw.items)){
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)){ delete raw.items[id]; continue; }
    /* The key is authoritative; older records did not duplicate it in .id. */
    rec.id = id;
    rec.level = Number.isFinite(rec.level)
      ? Math.min(MASTERY_MAX_LEVEL, Math.max(0, Math.floor(rec.level))) : 0;
    rec.due = Number.isFinite(rec.due) ? rec.due : 0;
    for (const key of ['wrong','correct','streak','revealed','skipped'])
      if (rec[key] !== undefined)
        rec[key] = Number.isFinite(rec[key]) ? Math.max(0, Math.floor(rec[key])) : 0;
  }
  return raw;
}

/* One-time conversion of the old mistake log so nobody loses their queue. */
function migrateLegacyReview(){
  const legacy = store.get(RKEY, null);
  const m = emptyMastery();
  if (legacy && typeof legacy === 'object' && !Array.isArray(legacy)){
    const now = Date.now();
    for (const [id, rec] of Object.entries(legacy)){
      if (!rec || typeof rec !== 'object') continue;
      m.items[id] = {
        id,
        level: 0,
        wrong: rec.wrongCount || 0,
        correct: rec.correctCount || 0,
        streak: rec.correctStreak || 0,
        due: now,                        // everything from the old log is due now
        last: rec.lastAttemptAt || now,
        courseId: rec.courseId || '',
        courseTitle: rec.courseTitle || '',
        firstWrongAt: rec.firstWrongAt || now,
      };
    }
    /* keep the legacy key intact for one release as a safety net */
  }
  store.set(MKEY, m);
  return m;
}

function masteryFor(m, id){
  return m.items[id] || null;
}

/* Fold one answer into an already-loaded mastery model. */
function foldMastery(m, it, answer, now){
  const correct = Number.isInteger(answer) && answer >= 0 && answer === it.ans;
  const revealed = answer === -1, skipped = answer === -2;
  const rec = m.items[it.id] || {
    id: it.id, level: 0, wrong: 0, correct: 0, streak: 0,
    due: now, last: now, courseId: it.courseId, courseTitle: it.courseTitle,
    firstWrongAt: null,
  };

  rec.id = it.id;
  rec.courseId = rec.courseId || it.courseId || '';
  rec.courseTitle = rec.courseTitle || it.courseTitle || '';
  rec.last = now;

  if (correct){
    rec.correct = (rec.correct || 0) + 1;
    rec.streak = (rec.streak || 0) + 1;
    /* Only a real answer promotes. Revealing the answer is not mastery. */
    rec.level = Math.min(MASTERY_MAX_LEVEL, (rec.level || 0) + 1);
  } else {
    rec.wrong = (rec.wrong || 0) + 1;
    rec.streak = 0;
    rec.level = 0;
    rec.firstWrongAt = rec.firstWrongAt || now;
    /* Reveals and unanswered exam items are not mastery; keep both due now
       while preserving which of the two happened in the audit counters. */
    if (revealed) rec.revealed = (rec.revealed || 0) + 1;
    if (skipped) rec.skipped = (rec.skipped || 0) + 1;
  }

  rec.due = now + MASTERY_INTERVALS[rec.level] * 86400000;
  m.items[it.id] = rec;
  return rec;
}
function updateMastery(it, answer, now){
  const m = loadMastery();
  const rec = foldMastery(m, it, answer, now);
  store.set(MKEY, m);
  return rec;
}

/* Counts only questions that still exist in the bank, so the number shown on
   the home screen always matches what dueQuestions() will actually serve. */
function dueCount(now){
  const m = loadMastery();
  let n = 0;
  for (const [key, rec] of Object.entries(m.items)){
    /* No level filter: a level-5 question is still scheduled (every 28 days),
       so it must still be counted when its date comes round. */
    if ((rec.due || 0) > now) continue;
    /* The map key is the id; rec.id is only a mirror and old records may lack
       it, which used to make a perfectly valid due question invisible. */
    if (!ITEMS[key]) continue;                     // question left the bank
    n++;
  }
  return n;
}

/* Due questions, most overdue first. Level 5 is included: it comes back
 * every 28 days, which is what the interval table promises. */
function dueQuestions(now){
  const m = loadMastery();
  const out = [];
  for (const [key, rec] of Object.entries(m.items)){
    if ((rec.due || 0) > now) continue;
    const it = ITEMS[key];
    if (!it) continue;                       // question removed from the bank
    out.push({ rec, it });
  }
  out.sort((a, b) => (a.rec.due || 0) - (b.rec.due || 0) || (a.rec.level || 0) - (b.rec.level || 0));
  return out;
}

/* Counts used by the home panel and the analytics screen. */
function masterySummary(now){
  const m = loadMastery();
  const s = {tracked:0, due:0, mastered:0, byLevel:[0,0,0,0,0,0]};
  for (const [key, rec] of Object.entries(m.items)){
    if (!ITEMS[key]) continue;                 // removed questions are not progress
    s.tracked++;
    const lvl = Math.min(MASTERY_MAX_LEVEL, Math.max(0, rec.level || 0));
    s.byLevel[lvl]++;
    if (rec.level >= MASTERY_STABLE) s.mastered++;
    /* `due` must agree with dueCount(), which no longer excludes level 5. */
    if ((rec.due || 0) <= now) s.due++;
  }
  return s;
}

/* "بعد 3 أيام" / "بعد ساعتين" for the next scheduled review. */
function nextDueIn(){
  const m = loadMastery();
  const now = Date.now();
  let soonest = Infinity;
  for (const [key, rec] of Object.entries(m.items)){
    /* Level 5 included: it still has a date (28 days out). */
    if ((rec.due || 0) > now && rec.due < soonest && ITEMS[key]) soonest = rec.due;
  }
  if (!isFinite(soonest)) return '';
  const ms = soonest - now;
  const days = Math.ceil(ms / 86400000);
  if (days >= 2) return days + ' أيام';
  const hours = Math.ceil(ms / 3600000);
  if (hours >= 2) return hours + ' ساعة';
  return 'ساعة';
}

/* Small distribution bars shown under the review panel. */
function masteryBars(m){
  const labels = ['مبتدئ', 'يتحسن', 'جيد', 'متقن جزئيًا', 'متقن', 'مستقر'];
  const max = Math.max(1, ...m.byLevel);
  const rows = m.byLevel.map((n, i) => {
    const cls = i >= MASTERY_MASTERED ? 'var(--ok)' : i === 0 ? 'var(--bad)' : i <= 2 ? 'var(--warn)' : 'var(--accent)';
    return `<div class="lv-row">
      <span class="lv-lbl">${labels[i]}</span>
      <div class="lv-track"><i style="width:${Math.round(n/max*100)}%;background:${cls}"></i></div>
      <span class="lv-n">${n}</span>
    </div>`;
  }).join('');
  /* Kept as a disclosure: the full distribution is real information, but on
     the home page it used to swamp the review card. Closed by default, still
     in the DOM so nothing is lost and no extra click is needed to render. */
  return `<details class="lv-wrap">
    <summary class="lv-head">توزيع مستويات الإتقان — ${m.tracked} سؤال متتبَّع${m.mastered ? `، ${m.mastered} وصل للمستوى المستقر` : ''}</summary>
    <div class="lv-body">${rows}</div>
  </details>`;
}

function daysUntil(ts, now){
  return Math.max(0, Math.ceil((ts - now) / 86400000));
}

/* Single funnel for every answer the student gives.
   Order matters: the audit trail is written first so a later failure can never
   lose the attempt, then the mastery model, then the live session counters. */
function recordAttempt(q, answer, course){
  if (!q || !q.id) return;
  const now = Date.now();
  recordHistoryAttempt(q, answer, course);
  updateHistorySession();
  updateMastery(q, answer, now);
}

/* Exam submission records the whole paper at once. Re-serialising the growing
   history and mastery stores after every question turned a 188-question exam
   into 568 storage writes and needless main-thread work on phones. */
function recordAttemptBatch(entries, course){
  const valid = entries.filter(({q}) => q && q.id);
  if (!valid.length) return;
  const now = Date.now();
  const h = loadHistory();
  const m = loadMastery();
  for (const {q, answer} of valid){
    appendHistoryAttempt(h, q, answer, course, now);
    foldMastery(m, q, answer, now);
  }
  pruneHistory(h, now);
  saveHistory(h);                 // audit trail first
  store.set(MKEY, m);             // then the review schedule
  updateHistorySession();         // finally the live session counters
}

/* Kept for the home screen and the review button: how many questions are due. */
function getReviewCount(){ return dueCount(Date.now()); }

/* ------------------------------------------------------------------ *
 * Analytics -- everything here is derived from the attempt history, so the
 * numbers always match what the student actually did.
 * ------------------------------------------------------------------ */
function computeAnalytics(){
  const h = loadHistory();
  const stats = {
    total: 0, correct: 0, wrong: 0, revealed: 0, skipped: 0,
    byCourse: {}, bySection: {}, byDay: {},
    firstAt: null, lastAt: null, streak: h.streak || {current:0,best:0},
    uniqueQuestions: new Set(),
    sessions: h.sessions.length,
  };
  for (const a of h.attempts){
    stats.total++;
    if (a.o === 'correct') stats.correct++;
    else if (a.o === 'wrong') stats.wrong++;
    else if (a.o === 'revealed') stats.revealed++;
    else stats.skipped++;
    stats.uniqueQuestions.add(a.id);
    if (!stats.firstAt || a.t < stats.firstAt) stats.firstAt = a.t;
    if (!stats.lastAt || a.t > stats.lastAt) stats.lastAt = a.t;

    const courseKey = a.c || 'unknown';
    if (!stats.byCourse[courseKey]) stats.byCourse[courseKey] = {total:0, correct:0, wrong:0, revealed:0, skipped:0};
    const bc = stats.byCourse[courseKey];
    bc.total++; bc[a.o]++;

    if (a.s){
      const secKey = courseKey + '/' + a.s;
      if (!stats.bySection[secKey]) stats.bySection[secKey] = {total:0, correct:0, wrong:0, revealed:0, skipped:0};
      const bs = stats.bySection[secKey];
      bs.total++; bs[a.o]++;
    }

    const day = dayKey(a.t);
    if (!stats.byDay[day]) stats.byDay[day] = {total:0, correct:0};
    stats.byDay[day].total++;
    if (a.o === 'correct') stats.byDay[day].correct++;
  }
  stats.uniqueCount = stats.uniqueQuestions.size;
  stats.accuracy = stats.total ? Math.round(stats.correct / stats.total * 100) : 0;
  return stats;
}

function accuracyOf(bucket){
  return bucket && bucket.total ? Math.round(bucket.correct / bucket.total * 100) : 0;
}

/* Sections ranked worst-first, but only where there is a meaningful sample. */
function weakSections(stats, minAttempts = 3){
  return Object.entries(stats.bySection)
    .map(([key, b]) => {
      const [courseId, sectionId] = key.split('/');
      const meta = sectionMeta(courseId, sectionId);
      return {courseId, sectionId, title: meta.sectionTitle, course: meta.courseTitle,
              ...b, accuracy: accuracyOf(b)};
    })
    .filter(x => x.total >= minAttempts)
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
}

function sectionMeta(courseId, sectionId){
  const course = DATA.find(c => c.id === courseId);
  const section = course?.sections.find(x => x.id === sectionId);
  return {courseTitle: course?.title || courseId, sectionTitle: section?.title || sectionId};
}

/* Last `days` calendar days, oldest first, for the activity chart. */
function recentDays(n){
  const out = [];
  const now = Date.now();
  for (let i = n - 1; i >= 0; i--){
    out.push(dayKey(now - i * 86400000));
  }
  return out;
}

/* Questions answered wrong most often in the history. */
function hardestQuestions(limit = 10){
  const h = loadHistory();
  const agg = new Map();
  for (const a of h.attempts){
    if (!agg.has(a.id)) agg.set(a.id, {id:a.id, wrong:0, correct:0, revealed:0, skipped:0, last:0});
    const row = agg.get(a.id);
    if (a.o === 'wrong') row.wrong++;
    else if (a.o === 'correct') row.correct++;
    else if (a.o === 'revealed') row.revealed++;
    else row.skipped++;
    row.last = Math.max(row.last, a.t);
  }
  const misses = r => r.wrong + r.revealed + r.skipped;
  return [...agg.values()]
    .filter(r => misses(r) > 0 && ITEMS[r.id])
    .sort((a, b) => misses(b) - misses(a) || b.last - a.last)
    .slice(0, limit)
    .map(r => Object.assign(r, {item: ITEMS[r.id]}));
}

/* Items the student has never answered at all, newest-first is meaningless
   here -- we just need the count and a sample for the "keep going" nudge. */
function unansweredQuestions(){
  const h = loadHistory();
  const seen = new Set(h.attempts.map(a => a.id));
  const out = [];
  DATA.forEach(c => c.sections.forEach(s => s.items.forEach(it => {
    if (!seen.has(it.id)) out.push(Object.assign({_course:c, _section:s}, it));
  })));
  return out;
}
