/* Source module: 47-practical-reader
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional.
   Split from 45-practical.js in the 2026-12-23 audit (F20): slide reader,
   navigation, zoom viewer, modals, swipe/keyboard handling. */
function practicalModalHTML(){
  const deck = practicalData[practical.deckId];
  const slide = deck.slides[practical.idx];
  return `
  <div class="pr-modal" id="prModal-overview" hidden>
    <section class="pr-modal-card pr-overview-card" role="dialog" aria-modal="true" aria-labelledby="prOverviewTitle">
      <header class="pr-modal-head"><div><span>انتقل مباشرة</span><h2 id="prOverviewTitle">فهرس الشرائح</h2></div><button class="icon-btn" type="button" data-practical-close aria-label="إغلاق الفهرس">${IC.close}</button></header>
      <div class="pr-slide-list">${deck.slides.map((item, i) => `<button type="button" data-practical-slide="${i}" class="${i === practical.idx ? 'current' : ''}" ${i === practical.idx ? 'aria-current="step"' : ''}><b dir="ltr">${String(i+1).padStart(2,'0')}</b><span>${esc(item.title)}</span></button>`).join('')}</div>
    </section>
  </div>
  <div class="pr-modal" id="prModal-notes" hidden>
    <section class="pr-modal-card pr-notes-card" role="dialog" aria-modal="true" aria-labelledby="prNotesTitle">
      <header class="pr-modal-head"><div><span>شرح إضافي وخطوات التطبيق</span><h2 id="prNotesTitle">${practical.idx + 1} · ${esc(slide.title)}</h2></div><button class="icon-btn" type="button" data-practical-close aria-label="إغلاق الملاحظات">${IC.close}</button></header>
      <p class="pr-notes-text" id="prNotesText">${esc(slide.notes)}</p>
      <p class="pr-notes-source">${esc(slide.source)}</p>
    </section>
  </div>
  <div class="pr-modal" id="prModal-zoom" hidden>
    <section class="pr-modal-card pr-zoom-card" role="dialog" aria-modal="true" aria-labelledby="prZoomTitle">
      <header class="pr-modal-head pr-zoom-toolbar">
        <div><span>صورة المعمل الأصلية</span><h2 id="prZoomTitle">تكبير الصورة</h2></div>
        <div class="pr-zoom-actions">
          <button class="icon-btn" id="prZoomMinus" type="button" aria-label="تصغير الصورة">${IC.minus}</button>
          <span id="prZoomPercent" dir="ltr">100%</span>
          <button class="icon-btn" id="prZoomPlus" type="button" aria-label="تكبير الصورة">${IC.plus}</button>
          <button class="ghost-btn" id="prZoomReset" type="button">ملاءمة</button>
          <button class="icon-btn" type="button" data-practical-close aria-label="إغلاق الصورة">${IC.close}</button>
        </div>
        <div class="pr-zoom-photo-nav" id="prZoomPhotoNav" role="group" aria-label="التنقل بين صور الشريحة" hidden>
          <button class="ghost-btn" id="prZoomPhotoPrev" type="button" aria-label="الصورة السابقة" title="الصورة السابقة (←)">${IC.chevRight} السابقة</button>
          <span id="prZoomPhotoCount" dir="ltr" aria-live="polite" aria-atomic="true"></span>
          <button class="ghost-btn" id="prZoomPhotoNext" type="button" aria-label="الصورة التالية" title="الصورة التالية (→)">التالية ${IC.chevLeft}</button>
        </div>
      </header>
      <div class="pr-zoom-view" id="prZoomView" tabindex="0"><img id="prZoomImg" alt=""></div>
      <p class="pr-zoom-caption" id="prZoomCaption"></p>
    </section>
  </div>`;
}

function readerTopHTML(meta){
  return `<div class="pr-reader-top">
    <button class="icon-btn ghost" id="prExit" type="button">→ العملي</button>
    <div class="pr-reader-course"><span aria-hidden="true">${meta.id === 'db' ? IC.database : IC.code}</span><div><b>${esc(meta.title)}</b><small>العملي · نظم المعلومات الأعمال</small></div></div>
    <span class="pr-counter" id="prCounter" dir="ltr">-- / ${meta.slideCount}</span>
  </div>`;
}

function renderPresentation(){
  const meta = practicalDeckMeta(practical.deckId);
  if (!meta){ openPractical(); return; }
  const deck = practicalData[meta.id];
  if (!deck){
    app.innerHTML = `<div class="pr-reader" id="prReader">${readerTopHTML(meta)}
      <section class="pr-load-state" aria-live="polite">
        <span class="pr-load-icon" aria-hidden="true">${meta.id === 'db' ? IC.database : IC.code}</span>
        ${practical.error
          ? `<h1>العرض غير متاح حاليًا</h1><p>${esc(practical.error)}</p><button class="primary" id="prRetry" type="button">حاول مرة أخرى</button>`
          : `<div class="pr-spinner" aria-hidden="true"></div><h1>بنجهّز عرض ${esc(meta.title)}…</h1><p>أول تحميل بس للعرض، وبعدها هيفتح بسرعة.</p>`}
        <button class="ghost-btn" id="prLoadingBack" type="button">رجوع لصفحة العملي</button>
      </section></div>`;
    $('#prExit').onclick = openPractical;
    $('#prLoadingBack').onclick = openPractical;
    if ($('#prRetry')) $('#prRetry').onclick = () => openPresentation(meta.id, practical.pendingIndex);
    return;
  }

  const slide = deck.slides[practical.idx];
  const isCover = slide.kind === 'cover', isEnd = slide.kind === 'end';
  const reduced = practicalReducedMotion();
  const hasSteps = slide.cards.length > 1 && !isCover && !isEnd;
  if (isCover || isEnd || reduced) practical.step = 99;
  const code = slide.code ? `<pre class="pr-code ${slide.code.split('\n').length > 10 ? 'long' : ''}" tabindex="0" aria-label="مثال كود"><code>${practicalColorCode(slide.code)}</code></pre>` : '';
  const cards = slide.cards.length ? `<div class="pr-cards">${slide.cards.map((card, i) => {
    if (slide.cards.length === 1 && !isCover && !isEnd){
      return `<button class="pr-card pr-reveal" type="button" aria-expanded="false"><strong>${esc(card[0])}</strong><span>${esc(card[1])}</span><small>اضغط لكشف الشرح ＋</small></button>`;
    }
    const shown = !hasSteps || i < practical.step;
    return `<div class="pr-card ${hasSteps ? 'pr-step' : ''} ${shown ? 'shown' : ''}" data-pr-step="${i}"><strong>${esc(card[0])}</strong><span>${esc(card[1])}</span></div>`;
  }).join('')}</div>` : '';
  const demo = slide.photos ? practicalPhotoHTML(slide) : slide.demo ? practicalDemoHTML(slide.demo) : '';
  const body = `<header class="pr-slide-head">
      <h1 class="pr-slide-title" id="prSlideTitle" tabindex="-1">${esc(slide.title)}</h1>
      <p class="pr-slide-desc">${esc(slide.desc)}</p>
    </header>
    ${slide.code && slide.demo ? `<div class="pr-split">${code}${demo}</div>` : code + demo}
    ${cards}${slide.quiz ? practicalQuizHTML(slide) : ''}`;
  const art = isCover ? `<aside class="pr-cover-art" aria-hidden="true">
      <span class="pr-art-top" dir="ltr">PRACTICAL / LAB</span>
      <div class="pr-art-orbit"><strong class="pr-art-code" dir="ltr">${esc(meta.artCode).replace(/\n/g,'<br>')}</strong></div>
      <p class="pr-art-title">${esc(meta.artTitle)}</p>
      <span class="pr-art-bottom"><i></i> شرح مبسّط · صور أصلية · تطبيق</span>
    </aside>` : '';
  const compact = slide.code && slide.cards.length ? 'compact' : '';
  const mixed = slide.quiz && slide.demo ? 'mixed' : '';
  const progress = Math.round((practical.idx + 1) / deck.slides.length * 100);

  app.innerHTML = `<div class="pr-reader" id="prReader" data-deck="${esc(meta.id)}">
    ${readerTopHTML(meta)}
    <div class="pr-progress" role="progressbar" aria-label="تقدم العرض" aria-valuemin="1" aria-valuemax="${deck.slides.length}" aria-valuenow="${practical.idx + 1}"><i style="width:${progress}%"></i></div>
    <section class="pr-stage ${esc(slide.kind || '')}" id="prStage" aria-labelledby="prSlideTitle">
      <div class="pr-stage-meta"><span>${esc(meta.deckLabel)} <b dir="ltr">/ ${String(practical.idx + 1).padStart(2,'0')}</b></span><span class="pr-mode">${practicalModeLabel(slide)}</span></div>
      <div class="pr-stage-body ${isCover ? 'pr-cover-layout' : ''}">
        <article class="pr-content ${compact} ${mixed}" id="prContent">${body}</article>${art}
      </div>
      <p class="pr-source" id="prSource">${esc(slide.source)}</p>
    </section>
    <div class="pr-controls" aria-label="أدوات العرض">
      <div class="pr-nav-controls">
        <button class="ghost-btn" id="prPrev" type="button" ${practical.idx === 0 ? 'disabled' : ''}>→ السابق</button>
        <button class="primary" id="prNext" type="button"><span id="prNextLabel"></span> <span aria-hidden="true">←</span></button>
      </div>
      <div class="pr-tool-controls">
        <button class="pr-tool" id="prOverview" type="button" title="فهرس الشرائح (O)">${IC.slides}<span>الفهرس</span><kbd>O</kbd></button>
        <button class="pr-tool" id="prSpeaker" type="button" title="ملاحظات الشرح (S)">${IC.notes}<span>الشرح</span><kbd>S</kbd></button>
        <button class="pr-tool" id="prReplay" type="button" title="إعادة الشريحة (R)">${IC.replay}<span>إعادة</span><kbd>R</kbd></button>
        <button class="pr-tool" id="prFull" type="button" title="ملء الشاشة (F)">${IC.expand}<span>ملء الشاشة</span><kbd>F</kbd></button>
      </div>
    </div>
    <p class="pr-reader-hint"><span><kbd>Space</kbd> / <kbd>→</kbd> التالي</span><span><kbd>←</kbd> السابق</span><span>اسحب أفقيًا على الموبايل للتنقل</span></p>
    <div class="sr-only" id="prLive" role="status" aria-live="polite"></div>
    ${practicalModalHTML()}
  </div>`;

  $('#prCounter').textContent = `${String(practical.idx + 1).padStart(2,'0')} / ${deck.slides.length}`;
  $('#prExit').onclick = openPractical;
  $('#prPrev').onclick = practicalPrev;
  $('#prNext').onclick = practicalNext;
  $('#prReplay').onclick = practicalReplay;
  $('#prOverview').onclick = () => openPracticalModal('overview');
  $('#prSpeaker').onclick = () => openPracticalModal('notes');
  $('#prFull').onclick = practicalFullscreen;
  $('#prZoomMinus').onclick = () => changePracticalZoom(-0.5);
  $('#prZoomPlus').onclick = () => changePracticalZoom(0.5);
  $('#prZoomReset').onclick = () => { practical.zoomScale = 1; sizePracticalZoom(); };
  $('#prZoomPhotoPrev').onclick = () => stepPracticalPhoto(-1);
  $('#prZoomPhotoNext').onclick = () => stepPracticalPhoto(1);

  document.querySelectorAll('[data-practical-close]').forEach(button => { button.onclick = () => closePracticalModal(); });
  document.querySelectorAll('.pr-modal').forEach(modal => {
    modal.onclick = event => { if (event.target === modal) closePracticalModal(); };
  });
  document.querySelectorAll('[data-practical-slide]').forEach(button => {
    button.onclick = () => { closePracticalModal(false); practicalGoTo(Number(button.dataset.practicalSlide)); };
  });
  document.querySelectorAll('[data-practical-answer]').forEach(button => {
    button.onclick = () => choosePracticalAnswer(Number(button.dataset.practicalAnswer));
    button.onkeydown = event => {
      if (!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const options = [...document.querySelectorAll('[data-practical-answer]')];
      const current = options.indexOf(button);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
        : (current + (['ArrowDown','ArrowLeft'].includes(event.key) ? 1 : -1) + options.length) % options.length;
      options[next].focus();
      if (button.getAttribute('aria-disabled') !== 'true') options[next].click();
    };
  });
  document.querySelectorAll('.pr-reveal').forEach(button => {
    button.onclick = () => {
      const open = button.classList.toggle('open');
      button.setAttribute('aria-expanded', String(open));
      $('small', button).textContent = open ? 'اضغط لإخفاء الشرح −' : 'اضغط لكشف الشرح ＋';
    };
  });
  bindPracticalDemo(slide.demo);
  if (slide.photos) bindPracticalPhotos();
  syncPracticalNextLabel();
  bindPracticalSwipe();
  isolatePracticalLanguages($('#prReader'));
  savePracticalPosition();
  practicalAnnounce(`الشريحة ${practical.idx + 1} من ${deck.slides.length}: ${slide.title}`);
}

function syncPracticalNextLabel(){
  const label = $('#prNextLabel'), button = $('#prNext');
  if (!label || !button) return;
  const deck = practicalData[practical.deckId];
  const remaining = document.querySelectorAll('#prContent .pr-step:not(.shown)').length;
  const total = document.querySelectorAll('#prContent .pr-step').length;
  if (remaining){
    label.textContent = `اكشف النقطة ${total - remaining + 1} من ${total}`;
    button.disabled = false;
  } else if (practical.idx === deck.slides.length - 1){
    label.textContent = 'نهاية العرض ✓';
    button.disabled = true;
  } else {
    label.textContent = 'الشريحة التالية';
    button.disabled = false;
  }
}

function practicalAnnounce(message){
  const live = $('#prLive');
  if (live) live.textContent = message;
}

function practicalGoTo(index, {revealAll = false} = {}){
  const deck = practicalData[practical.deckId];
  if (!deck) return;
  preparePracticalSlide(practical.deckId, Math.min(deck.slides.length - 1, Math.max(0, index)), {revealAll});
  renderPresentation();
  window.scrollTo(0,0);
}

function practicalNext(){
  const hidden = document.querySelector('#prContent .pr-step:not(.shown)');
  if (hidden){
    hidden.classList.add('shown');
    practical.step++;
    syncPracticalNextLabel();
    practicalAnnounce('ظهرت النقطة: ' + ($('strong', hidden)?.textContent || ''));
    return;
  }
  const deck = practicalData[practical.deckId];
  if (deck && practical.idx < deck.slides.length - 1) practicalGoTo(practical.idx + 1);
}

function practicalPrev(){
  if (practical.idx > 0) practicalGoTo(practical.idx - 1, {revealAll:true});
}

function practicalReplay(){
  preparePracticalSlide(practical.deckId, practical.idx);
  renderPresentation();
  practicalAnnounce('تمت إعادة الشريحة');
}

function resetPracticalZoomScroll(){
  const view = $('#prZoomView');
  if (!view) return;
  view.scrollTop = 0;
  view.scrollLeft = 0;
}

function updatePracticalZoomPhoto(){
  const slide = practicalData[practical.deckId].slides[practical.idx];
  const photos = slide.photos || [];
  const photo = photos[practical.shotIndex];
  if (!photo) return;
  const image = $('#prZoomImg');
  const source = photo.src;
  const settle = () => {
    if (image.getAttribute('src') !== source) return;
    sizePracticalZoom();
    resetPracticalZoomScroll();
  };
  image.alt = 'صورة مكبرة: ' + photo.label;
  image.onload = settle;
  image.src = source;
  $('#prZoomCaption').textContent = photo.label + ' • مقتبس من ملف المعمل الأصلي؛ قد تختلف الأسماء عن أمثلة الشرح الموحدة.';
  $('#prZoomPhotoNav').hidden = photos.length < 2;
  $('#prZoomPhotoCount').textContent = `${practical.shotIndex + 1} / ${photos.length}`;
  $('#prZoomPhotoPrev').disabled = practical.shotIndex === 0;
  $('#prZoomPhotoNext').disabled = practical.shotIndex === photos.length - 1;
  resetPracticalZoomScroll();
  if (image.complete && image.naturalWidth) settle();
}

function openPracticalPhotoZoom(){
  practical.zoomScale = 1;
  updatePracticalZoomPhoto();
  openPracticalModal('zoom');
  sizePracticalZoom();
  resetPracticalZoomScroll();
}

function sizePracticalZoom(){
  const image = $('#prZoomImg'), view = $('#prZoomView');
  if (!image || !view) return;
  $('#prZoomPercent').textContent = Math.round(practical.zoomScale * 100) + '%';
  if (!image.naturalWidth || !view.clientWidth || !view.clientHeight) return;
  const fit = Math.min((view.clientWidth - 24) / image.naturalWidth, (view.clientHeight - 24) / image.naturalHeight);
  image.style.width = Math.max(1, Math.round(image.naturalWidth * fit * practical.zoomScale)) + 'px';
  image.style.height = 'auto';
}

function changePracticalZoom(delta){
  practical.zoomScale = Math.min(4, Math.max(1, practical.zoomScale + delta));
  sizePracticalZoom();
}

function openPracticalModal(name){
  const modal = $(`#prModal-${name}`);
  if (!modal) return;
  practical.lastFocus = document.activeElement;
  practical.modal = name;
  modal.hidden = false;
  document.body.classList.add('pr-modal-open');
  const focusTarget = modal.querySelector('.current') || modal.querySelector('button');
  focusTarget?.focus();
  if (name === 'zoom') sizePracticalZoom();
}

function closePracticalModal(restoreFocus = true){
  if (!practical.modal) return;
  const modal = $(`#prModal-${practical.modal}`);
  if (modal) modal.hidden = true;
  practical.modal = null;
  document.body.classList.remove('pr-modal-open');
  if (restoreFocus && practical.lastFocus && practical.lastFocus.isConnected) practical.lastFocus.focus();
}

async function practicalFullscreen(){
  const reader = $('#prReader');
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (reader?.requestFullscreen) await reader.requestFullscreen();
    else throw new Error('unsupported');
  } catch {
    practicalAnnounce('ملء الشاشة غير متاح داخل هذه المعاينة. افتح الموقع في Chrome أو Edge لتفعيله.');
  }
}

document.addEventListener('fullscreenchange', () => {
  const button = $('#prFull');
  if (button){
    button.classList.toggle('active', !!document.fullscreenElement);
    $('span', button).textContent = document.fullscreenElement ? 'خروج من العرض' : 'ملء الشاشة';
  }
  if (practical.modal === 'zoom') sizePracticalZoom();
});
window.addEventListener('resize', () => { if (practical.modal === 'zoom') sizePracticalZoom(); });

function bindPracticalSwipe(){
  const stage = $('#prStage');
  if (!stage) return;
  stage.ontouchstart = event => {
    if (event.target.closest('button,input,select,textarea,pre,a')){ practical.touch = null; return; }
    const touch = event.touches[0];
    practical.touch = {x:touch.clientX, y:touch.clientY};
  };
  stage.ontouchend = event => {
    if (!practical.touch) return;
    const start = practical.touch;
    practical.touch = null;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x, dy = touch.clientY - start.y;
    if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    if (dx > 0) practicalNext(); else practicalPrev();
  };
}

/* Keep mixed Arabic/Latin runs legible without changing code or form values. */
function isolatePracticalLanguages(root){
  if (!root || !window.NodeFilter) return;
  const skip = 'bdi,pre,code,script,style,textarea,input,select,option,svg,kbd,.pr-art-code,.pr-art-top,.pr-counter,.pr-photo-count,.pr-zoom-percent';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node){
      return node.parentElement && !node.parentElement.closest(skip) && /[A-Za-z0-9]/.test(node.nodeValue)
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  const pattern = /[A-Za-z0-9](?:[A-Za-z0-9_ .;,#:+*\/=<>()[\]%–−…-]*[A-Za-z0-9_#);%])?/g;
  for (const node of nodes){
    const text = node.nodeValue;
    const matches = [...text.matchAll(pattern)];
    if (!matches.length) continue;
    let start = 0;
    const fragment = document.createDocumentFragment();
    for (const match of matches){
      if (match.index > start) fragment.append(document.createTextNode(text.slice(start, match.index)));
      const bdi = document.createElement('bdi');
      bdi.dir = 'ltr';
      bdi.className = 'ltr-run';
      bdi.textContent = match[0];
      fragment.append(bdi);
      start = match.index + match[0].length;
    }
    if (start < text.length) fragment.append(document.createTextNode(text.slice(start)));
    node.replaceWith(fragment);
  }
}

/* Reader keyboard contract. The quiz module ignores this view, so both sets
   of shortcuts coexist without competing for the same event. */
document.addEventListener('keydown', event => {
  if (state.view !== 'presentation' || !practicalData[practical.deckId]) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const modal = practical.modal ? $(`#prModal-${practical.modal}`) : null;
  if (event.key === 'Escape' && modal){
    event.preventDefault();
    closePracticalModal();
    return;
  }
  if (modal){
    if (practical.modal === 'zoom' && ['ArrowRight','ArrowLeft'].includes(event.key)
        && !(event.target?.closest?.('#prZoomView') && practical.zoomScale > 1)){
      /* Right/left mirror the reader's RTL photo order. When the zoomed image
         itself is focused at >100%, keep native arrow-key panning intact. */
      if (stepPracticalPhoto(event.key === 'ArrowRight' ? 1 : -1)) event.preventDefault();
      return;
    }
    if (practical.modal === 'zoom' && ['+','=','-','0'].includes(event.key)){
      event.preventDefault();
      if (event.key === '0'){ practical.zoomScale = 1; sizePracticalZoom(); }
      else changePracticalZoom(event.key === '-' ? -0.5 : 0.5);
      return;
    }
    if (event.key === 'Tab'){
      const controls = [...modal.querySelectorAll('button:not(:disabled),a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')];
      const first = controls[0], last = controls[controls.length - 1];
      if (!first){ event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === first){ event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last){ event.preventDefault(); first.focus(); }
    }
    return;
  }
  if (isTypingTarget(event.target)) return;
  if (event.target.closest?.('pre') && event.key.startsWith('Arrow')) return;
  if ((event.target.tagName === 'BUTTON' || event.target.closest?.('a')) && (event.key === ' ' || event.key === 'Enter')) return;
  const key = event.key.toLowerCase();
  if (['ArrowRight',' ','PageDown'].includes(event.key)){
    event.preventDefault(); practicalNext();
  } else if (['ArrowLeft','PageUp'].includes(event.key)){
    event.preventDefault(); practicalPrev();
  } else if (key === 'o') openPracticalModal('overview');
  else if (key === 's') openPracticalModal('notes');
  else if (key === 'r') practicalReplay();
  else if (key === 'f') practicalFullscreen();
  else if (/^[1-9]$/.test(event.key)){
    const button = document.querySelector(`[data-practical-answer="${Number(event.key)-1}"]`);
    if (button && button.getAttribute('aria-disabled') !== 'true'){ event.preventDefault(); button.click(); }
  }
});
