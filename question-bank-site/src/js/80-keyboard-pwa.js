/* Source module: 80-keyboard-pwa
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional. */
/* ---------- keyboard ---------- */
/* Ignore shortcuts while the user is typing in a real form control so the
   timer field and select boxes keep working normally. */
function isTypingTarget(el){
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || el.isContentEditable;
}

document.addEventListener('keydown', e => {
  if (state.view !== 'quiz') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (isTypingTarget(e.target)) return;

  const n = parseInt(e.key, 10);
  if (state.mode === 'exam'){
    /* one question per screen: numbers answer, arrows page, Enter submits */
    const q = state.quiz[state.idx];
    if (!q || !q.opts) return;
    if (n >= 1 && n <= q.opts.length){ state.answers[state.idx] = n-1; renderQuiz(); }
    if (e.key === 'ArrowLeft'){ if(state.idx < state.quiz.length-1){ state.idx++; renderQuiz(); window.scrollTo(0,0); } }
    if (e.key === 'ArrowRight'){ if(state.idx > 0){ state.idx--; renderQuiz(); window.scrollTo(0,0); } }
    if (e.key === 'Enter' && state.idx === state.quiz.length-1) finish();
    return;
  }

  /* study mode shows every question at once, so the shortcuts act on whichever
     card currently holds focus (or the first unanswered one). */
  const card = e.target.closest ? e.target.closest('.q') : null;
  let index = card ? Number(card.id.replace('q', '')) : -1;
  if (!(index >= 0) || index >= state.quiz.length){
    index = state.quiz.findIndex((_, i) => state.answers[i] === undefined);
  }
  const q = state.quiz[index];
  if (!q || !q.opts) return;
  if (n >= 1 && n <= q.opts.length){
    if (state.answers[index] !== undefined) return;   // locked after answering
    state.answers[index] = n-1;
    recordAttempt(q, n-1, state.course);
    renderQuiz();
    keepScroll(index);
    return;
  }
  if (e.key === 'Enter'){
    if (state.answers[index] === undefined){
      e.preventDefault();
      state.answers[index] = -1;
      recordAttempt(q, -1, state.course);
      renderQuiz();
      keepScroll(index);
    }
  }
});

/* ---------- periodic in-app support reminder ---------- */
const SUPPORT_NUDGE_KEY = 'qb.supportNudge.remaining.v1';
const SUPPORT_NUDGE_INTERVAL = 10 * 60 * 1000;
const supportNudgeNotice = document.getElementById('supportNotice');
const supportNudgeLink = document.getElementById('supportNoticeLink');
const supportNudgeClose = document.getElementById('supportNoticeClose');
const supportNudgePreviewMode = new URLSearchParams(location.search).get('support-preview') === '1';
const supportNudgePlatforms = [
  {key:'youtube', weight:70, label:'اشترك في قناة المطور على YouTube'},
  {key:'instagram', weight:15, label:'تابعني على Instagram'},
  {key:'facebook', weight:15, label:'تابعني على Facebook'},
];
const savedNudgeRemaining = store.get(SUPPORT_NUDGE_KEY, null);
let supportNudgeRemaining = Number.isFinite(savedNudgeRemaining)
  ? Math.max(0, Math.min(SUPPORT_NUDGE_INTERVAL, savedNudgeRemaining))
  : SUPPORT_NUDGE_INTERVAL;
let supportNudgeTimer = null;
let supportNudgeStartedAt = 0;
/* JSDOM boots many disposable page instances in tests; don't leave long-lived
   reminder timers in those windows. This guard has no effect in browsers. */
const supportNudgeEnabled = !/jsdom/i.test(navigator.userAgent || '');

function pauseSupportNudge(){
  if (supportNudgeTimer === null) return;
  clearTimeout(supportNudgeTimer);
  supportNudgeTimer = null;
  supportNudgeRemaining = Math.max(0, supportNudgeRemaining - (Date.now() - supportNudgeStartedAt));
  supportNudgeStartedAt = 0;
  store.set(SUPPORT_NUDGE_KEY, Math.ceil(supportNudgeRemaining));
}
function pickSupportPlatform(){
  let roll = Math.random() * supportNudgePlatforms.reduce((sum, option) => sum + option.weight, 0);
  const option = supportNudgePlatforms.find(candidate => (roll -= candidate.weight) < 0)
    || supportNudgePlatforms[supportNudgePlatforms.length - 1];
  const link = document.querySelector(`.social-link.${option.key}`);
  return link ? {...option, href:link.href} : null;
}
function resetSupportNudge(){
  if (!supportNudgeNotice) return;
  supportNudgeNotice.hidden = true;
  supportNudgeNotice.classList.remove('show');
  supportNudgeRemaining = SUPPORT_NUDGE_INTERVAL;
  supportNudgeStartedAt = 0;
  store.set(SUPPORT_NUDGE_KEY, supportNudgeRemaining);
  syncSupportNudge();
}
function showSupportNudge(persist = true){
  supportNudgeTimer = null;
  supportNudgeStartedAt = 0;
  supportNudgeRemaining = 0;
  if (persist) store.set(SUPPORT_NUDGE_KEY, 0);
  if (!supportNudgeNotice || document.hidden || state.view === 'quiz') return;
  const option = pickSupportPlatform();
  if (!option) return;
  supportNudgeLink.href = option.href;
  supportNudgeLink.textContent = option.label;
  supportNudgeLink.setAttribute('aria-label', option.label);
  supportNudgeNotice.hidden = false;
  supportNudgeNotice.classList.add('show');
}
function syncSupportNudge(){
  if (!supportNudgeEnabled || !supportNudgeNotice) return;
  if (supportNudgePreviewMode){
    if (!document.hidden && state.view !== 'quiz' && supportNudgeNotice.hidden) showSupportNudge(false);
    return;
  }
  if (document.hidden){ pauseSupportNudge(); return; }
  if (!supportNudgeNotice.hidden || supportNudgeTimer !== null) return;
  if (supportNudgeRemaining <= 0){
    /* Let the active-time counter run during a quiz, but hold the reminder
       until the session has ended. The next render after finishing shows it. */
    if (state.view !== 'quiz') showSupportNudge();
    return;
  }
  supportNudgeStartedAt = Date.now();
  supportNudgeTimer = setTimeout(showSupportNudge, supportNudgeRemaining);
}
if (supportNudgeClose) supportNudgeClose.onclick = resetSupportNudge;
if (supportNudgeLink) supportNudgeLink.onclick = resetSupportNudge;
document.addEventListener('visibilitychange', syncSupportNudge);
window.addEventListener('pagehide', pauseSupportNudge);
window.addEventListener('pageshow', syncSupportNudge);

/* ---------- PWA: offline + updates ----------
   This block must never break the app. Every call is wrapped because file://
   origins (and some in-app browsers) do not expose serviceWorker at all. */
(function initPWA(){
  const banner = document.getElementById('pwaToast');
  let dismissTimer = null;

  function toast(message, actionLabel, onAction, sticky){
    if (!banner) return;
    banner.innerHTML = '';
    const msg = document.createElement('span');
    msg.className = 'pwa-msg';
    msg.textContent = message;
    banner.appendChild(msg);
    if (actionLabel){
      const btn = document.createElement('button');
      btn.className = 'pwa-act';
      btn.type = 'button';
      btn.textContent = actionLabel;
      btn.onclick = () => { banner.classList.remove('show'); onAction && onAction(); };
      banner.appendChild(btn);
    }
    banner.classList.add('show');
    if (dismissTimer) clearTimeout(dismissTimer);
    if (!sticky) dismissTimer = setTimeout(() => banner.classList.remove('show'), 6000);
  }

  /* Offline / online indicator */
  function paintConnection(){
    if (navigator.onLine === false) toast('أنت غير متصل — الموقع شغال من النسخة المحفوظة', null, null, true);
    else if (banner && banner.classList.contains('show')) banner.classList.remove('show');
  }
  window.addEventListener('online', paintConnection);
  window.addEventListener('offline', paintConnection);
  if (navigator.onLine === false) paintConnection();

  if (!('serviceWorker' in navigator)) return;
  if (location.protocol === 'file:') return;   // SW is not available on file://

  navigator.serviceWorker.register('sw.js').then((reg) => {
    /* A new worker is waiting: offer a one-tap refresh. */
    function offerUpdate(worker){
      toast('فيه نسخة جديدة من الموقع', 'تحديث', () => {
        worker.postMessage('SKIP_WAITING');
      }, true);
    }
    if (reg.waiting) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const fresh = reg.installing;
      if (!fresh) return;
      fresh.addEventListener('statechange', () => {
        if (fresh.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(fresh);
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());

    /* Ask for a periodic update check (once a day is plenty). */
    setInterval(() => reg.update().catch(() => {}), 24 * 60 * 60 * 1000);
  }).catch((err) => {
    /* Registration failing must not affect studying. */
    if (window.console && console.warn) console.warn('SW registration skipped:', err && err.message);
  });
})();

render();
