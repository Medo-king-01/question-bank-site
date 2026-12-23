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

function shortcutDigit(key){
  if (/^[1-9]$/.test(key)) return Number(key);
  const arabic = '٠١٢٣٤٥٦٧٨٩'.indexOf(key);
  if (arabic > 0) return arabic;
  const eastern = '۰۱۲۳۴۵۶۷۸۹'.indexOf(key);
  return eastern > 0 ? eastern : NaN;
}

document.addEventListener('keydown', e => {
  /* An open image dialog owns the keyboard (including Escape and Tab). */
  if (document.querySelector('.lightbox') || document.querySelector('.finish-confirm')) return;
  if (state.view !== 'quiz') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (isTypingTarget(e.target)) return;

  const focusedOption = e.target.closest ? e.target.closest('.opt') : null;
  if (focusedOption && ['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
    e.preventDefault();
    const index = +focusedOption.dataset.q, q = state.quiz[index];
    if (!q || state.mode === 'study' && state.answers[index] !== undefined) return;
    const current = +focusedOption.dataset.o;
    const next = e.key === 'Home' ? 0
      : e.key === 'End' ? q.opts.length - 1
      : (current + (e.key === 'ArrowDown' ? 1 : -1) + q.opts.length) % q.opts.length;
    chooseOption(index, next);
    return;
  }

  /* Native controls must keep their native activation. In particular, Enter
     on a radio-button used to fall through to "reveal answer" below. */
  if ((e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar')
      && e.target.closest && e.target.closest('button,a,input,select,textarea,summary')) return;

  const n = shortcutDigit(e.key);
  if (state.mode === 'exam'){
    /* One question per screen: numbers answer, Up/Down choose, RTL arrows page. */
    const q = state.quiz[state.idx];
    if (!q || !q.opts) return;
    if (n >= 1 && n <= q.opts.length){ e.preventDefault();chooseOption(state.idx, n-1);return; }
    if (e.key === 'ArrowLeft' && state.idx < state.quiz.length-1){
      e.preventDefault();goToExamQuestion(state.idx + 1);return;
    }
    if (e.key === 'ArrowRight' && state.idx > 0){
      e.preventDefault();goToExamQuestion(state.idx - 1);return;
    }
    if (e.key === 'Enter' && state.idx === state.quiz.length-1){ e.preventDefault();requestFinish(); }
    return;
  }

  /* Study mode shows every question at once, so shortcuts act on whichever
     card currently holds focus (or the first unanswered one). */
  const card = e.target.closest ? e.target.closest('.q') : null;
  let index = card ? Number(card.id.replace('q', '')) : -1;
  if (!(index >= 0) || index >= state.quiz.length)
    index = state.quiz.findIndex((_, i) => state.answers[i] === undefined);
  const q = state.quiz[index];
  if (!q || !q.opts) return;
  if (n >= 1 && n <= q.opts.length){
    if (state.answers[index] !== undefined) return;   // locked after answering
    e.preventDefault();chooseOption(index, n-1);return;
  }
  if (e.key === 'Enter' && state.answers[index] === undefined){
    e.preventDefault();
    revealAnswer(index);   // refreshes one card in study mode (70-*.js)
  }
});

/* ---------- periodic in-app support reminder ---------- */
const SUPPORT_NUDGE_KEY = 'qb.supportNudge.remaining.v1';
const SUPPORT_NUDGE_DISMISSED_KEY = 'qb.supportNudge.dismissed.v1';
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
const supportNudgeEnabled = !/jsdom/i.test(navigator.userAgent || '') && store.get(SUPPORT_NUDGE_DISMISSED_KEY, null) !== true;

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
const supportNudgeNever = document.getElementById('supportNoticeNever');
if (supportNudgeNever) supportNudgeNever.onclick = () => {
  /* Permanent dismissal (F12), persisted apart from the snooze timer. */
  store.set(SUPPORT_NUDGE_DISMISSED_KEY, true);
  if (supportNudgeTimer !== null){ clearTimeout(supportNudgeTimer); supportNudgeTimer = null; }
  if (supportNudgeNotice){ supportNudgeNotice.hidden = true; supportNudgeNotice.classList.remove('show'); }
};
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
  let pendingWorker = null;
  let updateRequested = false;
  let reloading = false;

  function hideToast(){
    if (!banner) return;
    if (dismissTimer){ clearTimeout(dismissTimer);dismissTimer = null; }
    banner.classList.remove('show');
    banner.innerHTML = '';       // also removes a hidden live region from the a11y tree
  }
  function toast(message, actionLabel, onAction, sticky){
    if (!banner) return;
    if (dismissTimer){ clearTimeout(dismissTimer);dismissTimer = null; }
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
      btn.onclick = () => { hideToast();onAction && onAction(); };
      banner.appendChild(btn);
    }
    banner.classList.add('show');
    if (!sticky) dismissTimer = setTimeout(hideToast, 6000);
  }

  /* A new worker waits for explicit consent; never reload an active quiz just
     because the first worker installed or another tab updated the app. */
  function offerUpdate(worker){
    if (!worker || updateRequested) return;
    pendingWorker = worker;
    if (navigator.onLine === false){ maybeOfferUpdate();return; }
    toast('فيه نسخة جديدة من الموقع', 'تحديث', () => {
      updateRequested = true;
      const next = pendingWorker;
      pendingWorker = null;
      toast('جارٍ تثبيت التحديث…', null, null, true);
      next.postMessage('SKIP_WAITING');
    }, true);
  }

  /* Offline stays quiet; the online event shows an update prompt that had
     to wait for a connection. (Named maybeOfferUpdate, not paint*: it draws
     nothing while offline.) */
  function maybeOfferUpdate(){
    if (navigator.onLine === false) return;
    if (pendingWorker) offerUpdate(pendingWorker);
  }
  /* F21: warn once when localStorage is full. */
  window.addEventListener('qb:storage-full', () => {
    toast('مساحة التخزين على الجهاز ممتلئة — قد لا يُحفظ تقدّمك. فرّغ بعض المساحة ثم واصل.', null, null, false);
  });
  window.addEventListener('online', maybeOfferUpdate);
  window.addEventListener('offline', maybeOfferUpdate);
  if (navigator.onLine === false) maybeOfferUpdate();

  if (!('serviceWorker' in navigator)) return;
  if (location.protocol === 'file:') return;   // SW is not available on file://

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updateRequested || reloading) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const fresh = reg.installing;
      if (!fresh) return;
      fresh.addEventListener('statechange', () => {
        if (fresh.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(fresh);
      });
    });

    /* Ask for a periodic update check (once a day is plenty). */
    setInterval(() => reg.update().catch(() => {}), 24 * 60 * 60 * 1000);
  }).catch((err) => {
    /* Registration failing must not affect studying. */
    if (window.console && console.warn) console.warn('SW registration skipped:', err && err.message);
  });
})();

/* Footer entrance: fade the footer content up once it nears the viewport.
   The pending state is armed synchronously at load; without
   IntersectionObserver, or when the visitor prefers reduced motion, the
   footer simply stays visible. */
(function initFooterReveal(){
  const foot = document.querySelector('.foot');
  if(!foot) return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if(!('IntersectionObserver' in window)) return;
  foot.classList.add('foot-pending');
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if(!entry.isIntersecting) return;
      foot.classList.remove('foot-pending');
      foot.classList.add('foot-in');
      io.disconnect();
    });
  }, { threshold: .12 });
  io.observe(foot);
})();

render();
