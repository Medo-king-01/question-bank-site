/* Source module: 30-session-state
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional. */
function saveExamPrefs(){
  store.set('qb.examSettings', {count:state.examCount, timerEnabled:state.timerEnabled, timerMinutes:state.timerMinutes});
}
function saveSession(){
  if (state.view !== 'quiz' && state.view !== 'result') return;
  const s = {courseId: state.course.id, mode: state.mode, quiz: state.quiz,
             answers: state.answers, idx: state.idx, view: state.view,
             isReview:state.isReview, deadline:state.deadline,
             examRecorded:state.examRecorded, timeExpired:state.timeExpired,
             sessionId:state.sessionId, originCourseId:state.originCourseId || null,
             savedAt: Date.now()};
  /* A perfect result leaves nothing to resume: clear this course's saved
     session instead of storing it. Imperfect results stay saved so the
     wrong questions can be re-solved later. */
  if (s.view === 'result' && s.quiz.length && scoreNow().ok === s.quiz.length){
    removeCourseSession(s.courseId);
    return;
  }
  store.set(SKEY, s);   // legacy mirror: most recently saved session
  scheduleCourseSessionsWrite(s);
}
function loadSession(){ return store.get(SKEY, null) }

/* Per-course resumable sessions (qb.sessions.v1): leaving a quiz keeps the
   course's session, and starting another course no longer overwrites it.
   The legacy single qb.session merges in on read (older installs/tests). */
const COURSE_SESSIONS_KEY = 'qb.sessions.v1';
function loadCourseSessions(){
  const raw = store.get(COURSE_SESSIONS_KEY, null);
  const out = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? Object.assign({}, raw) : {};
  const legacy = loadSession();
  if (legacy && typeof legacy.courseId === 'string'){
    const current = out[legacy.courseId];
    if (!current || (legacy.savedAt || 0) >= (current.savedAt || 0)) out[legacy.courseId] = legacy;
  }
  return out;
}
function writeCourseSessions(map){
  try{
    if (Object.keys(map).length) store.set(COURSE_SESSIONS_KEY, map);
    else localStorage.removeItem(COURSE_SESSIONS_KEY);
  }catch{}
}
function putCourseSession(s){
  if (!s || typeof s.courseId !== 'string') return;
  const map = loadCourseSessions();
  map[s.courseId] = s;
  writeCourseSessions(map);
}
/* The map can hold several full quizzes; writing it on every answer would
   re-stringify all of them per tap. Coalesce writes (250ms) — the legacy
   key above is always current, and loadCourseSessions prefers the newer
   of the two by savedAt, so a tab close in the gap loses nothing. */
let courseSessionsTimer = null;
let pendingCourseSessions = {};
function scheduleCourseSessionsWrite(s){
  pendingCourseSessions[s.courseId] = s;
  if (courseSessionsTimer !== null) return;
  courseSessionsTimer = setTimeout(flushCourseSessionsWrite, 250);
}
function flushCourseSessionsWrite(){
  if (courseSessionsTimer !== null){ clearTimeout(courseSessionsTimer); courseSessionsTimer = null; }
  const pending = pendingCourseSessions;
  pendingCourseSessions = {};
  Object.values(pending).forEach(putCourseSession);
}
window.addEventListener('pagehide', flushCourseSessionsWrite);
function removeCourseSession(courseId){
  if (typeof courseId !== 'string') return;
  delete pendingCourseSessions[courseId];
  const map = loadCourseSessions();
  delete map[courseId];
  writeCourseSessions(map);
  const legacy = loadSession();
  if (legacy && legacy.courseId === courseId) dropSession();
}
function courseSession(courseId){
  const s = loadCourseSessions()[courseId];
  return validSession(s) ? s : null;
}
function sessionStats(s){
  const quiz = Array.isArray(s?.quiz) ? s.quiz : [];
  const answers = (s?.answers && typeof s.answers === 'object' && !Array.isArray(s.answers)) ? s.answers : {};
  let done = 0, pendingWrong = 0;
  quiz.forEach((q, i) => {
    const a = answers[i];
    if (a !== undefined) done++;
    if (a === undefined || a === -1 || a !== q.ans) pendingWrong++;
  });
  return {done, total: quiz.length, pendingWrong};
}
function sessionIsPerfectResult(s){
  if (!s || s.view !== 'result') return false;
  const stats = sessionStats(s);
  return stats.total > 0 && stats.pendingWrong === 0;
}
function resumableSessions(){
  return Object.values(loadCourseSessions())
    .filter(s => validSession(s) && !sessionIsPerfectResult(s))
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
}
function resolveSessionItem(q, courseId){
  if (!q || typeof q.q !== 'string' || !Array.isArray(q.opts) || q.opts.length < 2
      || !Number.isInteger(q.ans) || q.ans < 0 || q.ans >= q.opts.length) return null;
  if (typeof q.id === 'string' && ITEMS[q.id]) return ITEMS[q.id];
  /* Compatibility with sessions saved before question ids were persisted.
     Filtered sessions may span courses, so search every bank when necessary. */
  const hinted = DATA.find(c=>c.id===(q.courseId || courseId));
  const courses = hinted ? [hinted] : DATA;
  for (const course of courses)
    for (const section of course.sections){
      const match = section.items.find(item=>item.q===q.q && item.ans===q.ans);
      if (match) return match;
    }
  return null;
}
function validSession(s){
  if (!s || typeof s !== 'object' || Array.isArray(s) || typeof s.courseId !== 'string'
      || !Array.isArray(s.quiz) || !s.quiz.length) return false;
  const real = DATA.some(c=>c.id===s.courseId);
  const special = Object.hasOwn(SPECIAL_COURSES, s.courseId) ? SPECIAL_COURSES[s.courseId] : null;
  if (!real && !special) return false;
  if (!!s.isReview !== (special ? special.isReview : false)) return false;
  return s.quiz.every(q=>resolveSessionItem(q, s.courseId));
}
function resumeSession(courseId){
  const s = courseId ? loadCourseSessions()[courseId] : loadSession();
  if (!validSession(s)) {
    if (courseId) removeCourseSession(courseId); else dropSession();
    renderHome(); return;
  }
  const special = SPECIAL_COURSES[s.courseId];
  state.isReview = !!s.isReview;
  state.course = special
    ? {id:s.courseId, title:special.title, color:'var(--accent)', sections:[]}
    : DATA.find(c=>c.id===s.courseId);
  state.mode = s.mode === 'exam' ? 'exam' : 'study';
  state.quiz = s.quiz.map(q=>{
    const item = resolveSessionItem(q, s.courseId);
    return {...item, sec:item.sectionTitle};
  });
  /* Keep only answers that belong to an actual question and option. Never
     assign arbitrary storage keys onto a normal object (e.g. __proto__). */
  state.answers = {};
  if (s.answers && typeof s.answers === 'object' && !Array.isArray(s.answers)){
    state.quiz.forEach((q, i)=>{
      const answer = s.answers[i];
      if (Number.isInteger(answer) && answer >= 0 && answer < q.opts.length
          || state.mode === 'study' && answer === -1) state.answers[i] = answer;
    });
  }
  state.idx = Number.isInteger(s.idx) ? Math.min(Math.max(0, s.idx), s.quiz.length - 1) : 0;
  state.view = s.view === 'result' ? 'result' : 'quiz';
  state.deadline = state.mode === 'exam' && Number.isFinite(s.deadline) && s.deadline > 0 ? s.deadline : null;
  state.examRecorded = state.mode === 'exam' && state.view === 'result' && !!s.examRecorded;
  state.timeExpired = state.mode === 'exam' && !!s.timeExpired;
  state.originCourseId = s.courseId === '__search' && DATA.some(c=>c.id===s.originCourseId)
    ? s.originCourseId : null;
  const linked = typeof s.sessionId === 'string'
    && loadHistory().sessions.some(rec=>rec.id===s.sessionId);
  state.sessionId = linked ? s.sessionId : null;
  /* Very old saved quizzes had no history id. Re-link them instead of letting
     every post-resume answer disappear from the sessions audit trail. */
  if (!state.sessionId && state.view === 'quiz'){
    state.sessionId = openHistorySession({
      mode:state.mode, courseId:s.courseId, courseTitle:state.course.title,
      isReview:state.isReview, total:state.quiz.length,
    });
    updateHistorySession();
  }
  /* Finished but mistakes remain: resume straight into re-solving them
     (study mode, instant feedback). Solving them all correctly clears
     the saved session via saveSession's perfect-result rule. */
  if (state.view === 'result'){
    const wrong = state.quiz.map((q, i) => ({q, i, a: state.answers[i]}))
      .filter(x => x.a === undefined || x.a === -1 || x.a !== x.q.ans);
    if (wrong.length){
      state.mode = 'study';
      startQuiz(wrong.map(w => w.q), {review: state.isReview});
      return;
    }
  }
  render();
  /* UX: resume where the student actually stopped, not at the top. */
  if (state.view === 'quiz' && state.mode === 'study'){
    const i = state.quiz.findIndex((_, idx) => state.answers[idx] === undefined);
    if (i > 0){ keepScroll(i); return; }
  }
  window.scrollTo(0,0);
}
function dropSession(){ try{localStorage.removeItem(SKEY)}catch{} }

/* normalise every question into {q, opts:[], ans:int, fig} */
DATA.forEach(c => c.sections.forEach(s => {
  s.items = s.questions.map(raw => {
    const base = {courseId:c.id, courseTitle:c.title, sectionId:s.id, sectionTitle:s.title,
                  secType:s.type, fig: raw.fig || null, note: raw.note || ''};
    if (s.type === 'mcq') {
      return Object.assign(base, {id:raw.id, q: raw.q, opts: raw.options.slice(), ans: raw.ans});
    }
    return Object.assign(base, {id:raw.id, q: raw.q, opts: ['صح', 'خطأ'], ans: raw.ans ? 0 : 1});
  });
}));
/* Fast id -> item lookup used by the history and analytics views. */
const ITEMS = {};
DATA.forEach(c => c.sections.forEach(s => s.items.forEach(it => { ITEMS[it.id] = it; })));

const storedExamPrefs = store.get('qb.examSettings', {});
const examPrefs = storedExamPrefs && typeof storedExamPrefs === 'object' && !Array.isArray(storedExamPrefs)
  ? storedExamPrefs : {};
const state = {
  view: 'home', course: null, mode: 'study', picked: [], shuffle: false,
  studyAutoAdvance: store.get('qb.studyAutoAdvance', true) !== false,
  quiz: [], answers: {}, idx: 0, reviewed: false, isReview:false,
  examCount:['all','10','20','30','50','100'].includes(String(examPrefs.count))?String(examPrefs.count):'all',
  timerEnabled:examPrefs.timerEnabled === true,
  timerMinutes:Math.min(180,Math.max(1,Number(examPrefs.timerMinutes)||30)),
  deadline:null, examRecorded:false, timeExpired:false, sessionId:null,
  originCourseId:null, searchQuery:''
};
let examTimerHandle = null;
let examTimerWarnedDeadline = 0;   // one 1-minute announcement per deadline
function stopExamTimer(){
  if (examTimerHandle !== null){ clearInterval(examTimerHandle); examTimerHandle = null; }
}
function formatRemaining(ms){
  const seconds=Math.max(0,Math.ceil(ms/1000));
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
}
function startExamTimer(){
  stopExamTimer();
  if(state.view!=='quiz'||state.mode!=='exam'||!state.deadline)return;
  const tick=()=>{
    const left=Math.max(0,state.deadline-Date.now()),pill=$('#timerPill');
    if(pill){pill.textContent=formatRemaining(left);pill.classList.toggle('low',left<=60000);}
    if(left<=60000 && examTimerWarnedDeadline!==state.deadline){
      examTimerWarnedDeadline=state.deadline;
      const alertBox=$('#timerAlert');
      if(alertBox) alertBox.textContent='تنبيه: تبقى أقل من دقيقة على نهاية الوقت';
    }
    if(left<=0){stopExamTimer();finish(true);}
  };
  tick();
  if(state.view==='quiz')examTimerHandle=setInterval(tick,1000);
}
