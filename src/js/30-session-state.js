/* Source module: 30-session-state
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional. */
function saveExamPrefs(){
  store.set('qb.examSettings', {count:state.examCount, timerEnabled:state.timerEnabled, timerMinutes:state.timerMinutes});
}
function saveSession(){
  if (state.view !== 'quiz' && state.view !== 'result') { try{localStorage.removeItem(SKEY)}catch{} return }
  store.set(SKEY, {courseId: state.course.id, mode: state.mode, quiz: state.quiz,
                   answers: state.answers, idx: state.idx, view: state.view,
                   isReview:state.isReview, deadline:state.deadline,
                   examRecorded:state.examRecorded, timeExpired:state.timeExpired,
                   sessionId:state.sessionId, originCourseId:state.originCourseId || null});
}
function loadSession(){ return store.get(SKEY, null) }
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
function resumeSession(){
  const s = loadSession();
  if (!validSession(s)) { dropSession(); renderHome(); return; }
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
