/* Source module: 45-practical
   Practical lab hub and responsive, progressively enhanced slide reader.
   Deck payloads and lab captures are loaded on demand from src/practical/. */

const PRACTICAL_PROGRESS_KEY = 'qb.practical.v1';
const practicalData = Object.create(null);
const practicalLoads = Object.create(null);
const practical = {
  deckId: null,
  idx: 0,
  step: 0,
  shotIndex: 0,
  zoomScale: 1,
  pendingIndex: 0,
  loadToken: 0,
  error: '',
  modal: null,
  lastFocus: null,
  quizAnswers: Object.create(null),
  touch: null,
};

const PRACTICAL_PRODUCT_ROWS = [
  {pid:1, pname:'هاتف', producer:'Samsung', price:9000},
  {pid:2, pname:'شاشة', producer:'LG', price:6500},
  {pid:3, pname:'سماعة', producer:'Samsung', price:800},
];

function practicalDeckMeta(id){
  return PRACTICAL_DECKS.find(deck => deck.id === id) || null;
}

/* Generated src/practical/*.deck.js files call this one registration point. */
function registerPracticalDeck(deck){
  if (!deck || !practicalDeckMeta(deck.id) || !Array.isArray(deck.slides) || !deck.slides.length){
    throw new Error('Invalid practical deck payload');
  }
  practicalData[deck.id] = deck;
  return deck;
}
window.__registerPracticalDeck = registerPracticalDeck;

function loadPracticalDeck(id){
  if (practicalData[id]) return Promise.resolve(practicalData[id]);
  if (practicalLoads[id]) return practicalLoads[id];
  const meta = practicalDeckMeta(id);
  if (!meta) return Promise.reject(new Error('Unknown practical deck'));

  practicalLoads[id] = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    let settled = false;
    const timer = setTimeout(() => finish(new Error('timeout')), 20000);
    function finish(error){
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.remove();
      delete practicalLoads[id];
      if (error) reject(error);
      else if (practicalData[id]) resolve(practicalData[id]);
      else reject(new Error('Deck did not register'));
    }
    script.src = meta.script;
    script.async = true;
    script.dataset.practicalLoader = id;
    script.onload = () => finish();
    script.onerror = () => finish(new Error('network'));
    document.head.appendChild(script);
  });
  return practicalLoads[id];
}

function practicalStore(){
  const raw = store.get(PRACTICAL_PROGRESS_KEY, null);
  return raw && typeof raw === 'object' && raw.decks && typeof raw.decks === 'object'
    ? raw : {version:1, decks:{}};
}

function practicalDeckProgress(id){
  const meta = practicalDeckMeta(id);
  const last = meta ? meta.slideCount - 1 : 0;
  const raw = practicalStore().decks[id];
  if (!raw || typeof raw !== 'object') return {slide:0, maxSeen:0, started:false, completed:false};
  const slide = Number.isInteger(raw.slide) ? Math.min(last, Math.max(0, raw.slide)) : 0;
  const maxSeen = Number.isInteger(raw.maxSeen)
    ? Math.max(slide, Math.min(last, Math.max(0, raw.maxSeen))) : slide;
  const started = raw.started === true || slide > 0 || maxSeen > 0;
  return {slide, maxSeen, started, completed:started && raw.completed === true};
}

function savePracticalPosition(){
  const meta = practicalDeckMeta(practical.deckId);
  if (!meta || !practicalData[practical.deckId]) return;
  const saved = practicalStore();
  const decks = {};
  PRACTICAL_DECKS.forEach(deck => {
    if (saved.decks[deck.id] && typeof saved.decks[deck.id] === 'object') decks[deck.id] = saved.decks[deck.id];
  });
  const previous = practicalDeckProgress(meta.id);
  const last = meta.slideCount - 1;
  decks[meta.id] = {
    slide: practical.idx,
    maxSeen: Math.max(previous.maxSeen, practical.idx),
    started: true,
    completed: previous.completed || practical.idx === last,
    updatedAt: Date.now(),
  };
  store.set(PRACTICAL_PROGRESS_KEY, {version:1, decks});
}

function practicalReducedMotion(){
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function openPractical(){
  stopExamTimer();
  closeHistorySession(false);
  dropSession();
  practical.loadToken++;
  state.view = 'practical';
  state.course = null;
  state.isReview = false;
  state.searchQuery = '';
  render();
  window.scrollTo(0,0);
}

/* options may be a slide index or {index, revealAll}. */
function openPresentation(id, options = {}){
  const meta = practicalDeckMeta(id);
  if (!meta){ openPractical(); return; }
  const config = typeof options === 'number' ? {index:options} : (options || {});
  stopExamTimer();
  closeHistorySession(false);
  dropSession();
  const token = ++practical.loadToken;
  practical.deckId = id;
  practical.error = '';
  practical.pendingIndex = Number.isInteger(config.index)
    ? Math.min(meta.slideCount - 1, Math.max(0, config.index))
    : practicalDeckProgress(id).slide;
  practical.modal = null;
  state.view = 'presentation';
  state.course = null;
  state.isReview = false;
  state.searchQuery = '';

  if (practicalData[id]){
    preparePracticalSlide(id, practical.pendingIndex, {revealAll:!!config.revealAll});
    render();
    window.scrollTo(0,0);
    return;
  }
  render();
  window.scrollTo(0,0);
  loadPracticalDeck(id).then(() => {
    if (token !== practical.loadToken || state.view !== 'presentation' || practical.deckId !== id) return;
    preparePracticalSlide(id, practical.pendingIndex, {revealAll:!!config.revealAll});
    render();
  }).catch(() => {
    if (token !== practical.loadToken || state.view !== 'presentation' || practical.deckId !== id) return;
    practical.error = 'تعذّر تحميل العرض. لو أنت غير متصل، افتح العرض مرة وأنت متصل ثم جرّب تاني.';
    render();
  });
}

function preparePracticalSlide(id, index, {revealAll = false} = {}){
  const deck = practicalData[id];
  practical.deckId = id;
  practical.idx = Math.min(deck.slides.length - 1, Math.max(0, index));
  practical.step = revealAll ? 99 : 0;
  practical.shotIndex = 0;
  practical.zoomScale = 1;
  practical.modal = null;
}
