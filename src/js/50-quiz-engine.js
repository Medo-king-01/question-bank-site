/* Source module: 50-quiz-engine
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional. */
function shuffleArr(a){ a = a.slice(); for(let i=a.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]] } return a }

function buildPool(sectionIds, filterFn){
  const c=state.course;let pool=[];
  c.sections.filter(s=>sectionIds.includes(s.id)).forEach(s=>{
    s.items.forEach(it=>pool.push({...it,sec:s.title,secType:s.type,courseId:c.id,courseTitle:c.title}));
  });
  if(filterFn)pool=pool.filter(filterFn);
  return pool;
}
function startReview(){
  closeActiveQuiz();
  const due = dueQuestions(Date.now());
  if (!due.length){ renderHome(); return; }
  const pool = due.slice(0, 100).map(({it}) => ({
    ...it, sec: it.sectionTitle, secType: it.secType,
    courseId: it.courseId, courseTitle: it.courseTitle,
  }));
  stopExamTimer();
  state.course = {id:'__review', title:'مراجعة الأخطاء', color:'var(--accent)', sections:[]};
  state.mode = 'study'; state.isReview = true;
  state.quiz = pool; state.answers = {}; state.idx = 0; state.view = 'quiz';
  state.reviewed = false; state.deadline = null;
  state.examRecorded = false; state.timeExpired = false; state.originCourseId = null;
  state.sessionId = openHistorySession({
    mode: 'study', courseId: '__review', courseTitle: 'مراجعة الأخطاء',
    isReview: true, total: pool.length,
  });
  render(); window.scrollTo(0,0); focusWithoutScroll($('#qh0'));
}

function startQuiz(pool,options={}){
  closeActiveQuiz();
  if (!Object.hasOwn(SPECIAL_COURSES, state.course?.id)) state.originCourseId = null;
  let selected=pool?pool.slice():buildPool(state.picked);
  if(!pool&&state.mode==='exam'&&state.examCount!=='all'){
    const limit=Math.min(selected.length,Math.max(1,Number(state.examCount)||selected.length));
    if(limit<selected.length){const chosen=new Set(shuffleArr(selected.map((_,i)=>i)).slice(0,limit));selected=selected.filter((_,i)=>chosen.has(i));}
  }
  state.quiz=state.shuffle?shuffleArr(selected):selected;state.isReview=!!options.review;
  if(options.label&&state.course)state.course={...state.course,title:options.label};
  state.answers={};state.idx=0;state.view='quiz';state.reviewed=false;
  state.deadline=state.mode==='exam'&&state.timerEnabled?Date.now()+state.timerMinutes*60000:null;
  state.examRecorded=false;state.timeExpired=false;stopExamTimer();
  state.sessionId = openHistorySession({
    mode: state.mode,
    courseId: state.isReview ? '__review' : (state.course?.id || ''),
    courseTitle: state.isReview ? 'مراجعة الأخطاء' : (state.course?.title || ''),
    isReview: !!state.isReview,
    total: state.quiz.length,
  });
  render();window.scrollTo(0,0);focusWithoutScroll($('#qh0'));
}
