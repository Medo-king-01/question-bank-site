/* Source module: 30-session-state
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional. */
function saveExamPrefs(){
  store.set('qb.examSettings', {count:state.examCount, timerEnabled:state.timerEnabled, timerMinutes:state.timerMinutes});
}
function saveSession(){
  if (state.view !== 'quiz' && state.view !== 'result') { try{localStorage.removeItem(SKEY)}catch(e){} return }
  store.set(SKEY, {courseId: state.course.id, mode: state.mode, quiz: state.quiz,
                   answers: state.answers, idx: state.idx, view: state.view,
                   isReview:state.isReview, deadline:state.deadline,
                   examRecorded:state.examRecorded, timeExpired:state.timeExpired});
}
function loadSession(){ return store.get(SKEY, null) }
function validSession(s){
  if (!s || !s.courseId || !Array.isArray(s.quiz) || !s.quiz.length) return false;
  if (s.courseId === '__review' ? !s.isReview : !DATA.find(c=>c.id===s.courseId)) return false;
  return s.quiz.every(q => q && typeof q.q === 'string' && Array.isArray(q.opts) && q.opts.length >= 2
                           && Number.isInteger(q.ans) && q.ans >= 0 && q.ans < q.opts.length);
}
function resumeSession(){
  const s = loadSession(); if (!validSession(s)) { dropSession(); renderHome(); return; }
  state.isReview = !!s.isReview;
  state.course = state.isReview
    ? {id:'__review',title:'مراجعة الأخطاء',color:'var(--accent)',sections:[]}
    : DATA.find(c=>c.id===s.courseId);
  state.mode = s.mode === 'exam' ? 'exam' : 'study';
  state.quiz = s.quiz.map(q=>{
    const match = q.id ? null : DATA.find(c=>c.id===(q.courseId||s.courseId))?.sections
      .flatMap(sec=>sec.items).find(item=>item.q===q.q && item.ans===q.ans);
    return {...q, id:q.id || match?.id, courseId:q.courseId || match?.courseId || s.courseId,
            courseTitle:q.courseTitle || match?.courseTitle || state.course.title};
  });
  state.answers = s.answers || {};
  state.idx = Math.min(Math.max(0, s.idx || 0), s.quiz.length - 1);
  state.deadline = Number.isFinite(s.deadline) ? s.deadline : null;
  state.examRecorded = !!s.examRecorded;
  state.timeExpired = !!s.timeExpired;
  state.view = s.view === 'result' ? 'result' : 'quiz';
  render(); window.scrollTo(0,0);
}
function dropSession(){ try{localStorage.removeItem(SKEY)}catch(e){} }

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

const examPrefs = store.get('qb.examSettings', {});
const state = {
  view: 'home', course: null, mode: 'study', picked: [], shuffle: false,
  quiz: [], answers: {}, idx: 0, reviewed: false, isReview:false,
  examCount:['all','10','20','30','50','100'].includes(String(examPrefs.count))?String(examPrefs.count):'all',
  timerEnabled:!!examPrefs.timerEnabled,
  timerMinutes:Math.min(180,Math.max(1,Number(examPrefs.timerMinutes)||30)),
  deadline:null, examRecorded:false, timeExpired:false, sessionId:null,
  searchQuery:''
};
let examTimerHandle = null;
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
    if(left<=0){stopExamTimer();finish(true);}
  };
  tick();
  if(state.view==='quiz')examTimerHandle=setInterval(tick,1000);
}
