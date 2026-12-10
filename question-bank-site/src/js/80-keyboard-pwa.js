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
