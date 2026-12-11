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

function practicalDeckCard(deck){
  const progress = practicalDeckProgress(deck.id);
  const percent = progress.completed ? 100 : Math.round((progress.maxSeen + 1) / deck.slideCount * 100);
  const action = !progress.started ? 'ابدأ العرض' : progress.completed ? 'راجع العرض' : 'كمّل العرض';
  const icon = deck.id === 'db' ? IC.database : IC.code;
  return `
  <article class="pr-deck-card" data-practical-card="${esc(deck.id)}">
    <div class="pr-deck-head">
      <span class="pr-deck-icon" aria-hidden="true">${icon}</span>
      <span class="pr-deck-badge">${esc(deck.badge)}</span>
      ${progress.completed ? '<span class="pr-done-badge">✓ وصلت للنهاية</span>' : ''}
    </div>
    <h3>${esc(deck.title)}</h3>
    <p class="pr-deck-subtitle">${esc(deck.subtitle)}</p>
    <p class="pr-deck-desc">${esc(deck.description)}</p>
    <ul class="pr-topic-list" aria-label="موضوعات العرض">
      ${deck.topics.map(topic => `<li>${esc(topic)}</li>`).join('')}
    </ul>
    <div class="pr-deck-meta" aria-label="تفاصيل العرض">
      <span>${IC.slides}<b>${deck.slideCount}</b> شريحة</span>
      <span>${IC.clock}${esc(deck.duration)}</span>
      <span>${IC.image}${deck.photoCount} صورة</span>
    </div>
    <div class="pr-deck-progress">
      <div class="pr-deck-progress-copy">
        <span>${progress.started ? `وصلت للشريحة <b>${progress.maxSeen + 1}</b> من ${deck.slideCount}` : 'جاهز للبدء من الصفر'}</span>
        <b dir="ltr">${progress.started ? `${percent}%` : ''}</b>
      </div>
      <div class="pr-deck-track" role="progressbar" aria-label="تقدمك في ${esc(deck.title)}"
           aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.started ? percent : 0}">
        <i style="width:${progress.started ? percent : 0}%"></i>
      </div>
    </div>
    <div class="pr-deck-actions">
      <button class="primary" type="button" data-practical-open="${esc(deck.id)}">${action} <span aria-hidden="true">←</span></button>
      ${progress.started ? `<button class="ghost-btn" type="button" data-practical-restart="${esc(deck.id)}">من البداية</button>` : ''}
    </div>
    <button class="pr-course-link" type="button" data-practical-course="${esc(deck.courseId)}">بنك أسئلة المقرر <span aria-hidden="true">←</span></button>
  </article>`;
}

function renderPractical(){
  const totalSlides = PRACTICAL_DECKS.reduce((n, deck) => n + deck.slideCount, 0);
  const totalPhotos = PRACTICAL_DECKS.reduce((n, deck) => n + deck.photoCount, 0);
  const totalQuizzes = PRACTICAL_DECKS.reduce((n, deck) => n + deck.quizCount, 0);
  app.innerHTML = `
  <div class="pr-hub">
    <div class="pr-breadcrumb">
      <button class="icon-btn ghost" id="practicalHomeBtn" type="button">→ الرئيسية</button>
      <span>نظم المعلومات الأعمال <b>/</b> العملي</span>
    </div>

    <section class="pr-hero" aria-labelledby="practicalTitle">
      <div class="pr-hero-copy">
        <p class="hm-eyebrow">شعبة نظم المعلومات الأعمال</p>
        <h1 id="practicalTitle">العملي</h1>
        <p class="pr-hero-lede">من الشرح إلى التطبيق: عرضان تفاعليان يمشوا معاك خطوة بخطوة، بصور المعامل الأصلية وأمثلة جاهزة للتجربة.</p>
        <div class="hm-facts">
          <div class="hm-fact"><b>${PRACTICAL_DECKS.length}</b><span>عروض تفاعلية</span></div>
          <div class="hm-fact"><b>${totalSlides}</b><span>شريحة شرح وتطبيق</span></div>
          <div class="hm-fact"><b>${totalPhotos}</b><span>صورة من المعامل</span></div>
          <div class="hm-fact"><b>${totalQuizzes}</b><span>اختبارات قصيرة</span></div>
        </div>
      </div>
      <div class="pr-hero-art" aria-hidden="true">
        <span class="pr-hero-art-label" dir="ltr">PRACTICAL / LAB</span>
        <div class="pr-hero-orbit"><strong>SQL</strong><i></i></div>
        <span class="pr-hero-art-vb" dir="ltr">VB.NET</span>
        <p>افهم · جرّب · طبّق</p>
      </div>
    </section>

    <aside class="pr-safety" aria-label="ملاحظة عن بيئة التطبيق">
      <span class="pr-safety-icon" aria-hidden="true">${IC.bolt}</span>
      <div><b>بيئة تدريب آمنة</b><p>التجارب داخل العروض محاكاة تعليمية لا تتصل بقاعدة بيانات ولا تحفظ بياناتك. التنفيذ الفعلي يحتاج SQL Server أو Visual Studio حسب المقرر.</p></div>
    </aside>

    <section class="pr-catalog" aria-labelledby="practicalCatalogTitle">
      <div class="hm-section-head">
        <h2 class="hm-h2" id="practicalCatalogTitle">عروض المعمل</h2>
        <p class="hm-h2-sub">تقدمك في كل عرض بيتحفظ على جهازك، وتقدر ترجع له من نفس الشريحة.</p>
      </div>
      <div class="pr-deck-grid">${PRACTICAL_DECKS.map(practicalDeckCard).join('')}</div>
    </section>

    <section class="pr-help" aria-labelledby="practicalHelpTitle">
      <div><span class="pr-help-icon" aria-hidden="true">${IC.slides}</span><div><h2 id="practicalHelpTitle">تحكّم في العرض بالطريقة اللي تريحك</h2><p>بالأزرار أو اللمس أو لوحة المفاتيح.</p></div></div>
      <dl class="pr-shortcuts">
        <div><dt><kbd>Space</kbd> / <kbd>→</kbd></dt><dd>كشف نقطة أو التالي</dd></div>
        <div><dt><kbd>←</kbd></dt><dd>السابق</dd></div>
        <div><dt><kbd>O</kbd></dt><dd>فهرس الشرائح</dd></div>
        <div><dt><kbd>S</kbd></dt><dd>ملاحظات الشرح</dd></div>
        <div><dt><kbd>R</kbd> / <kbd>F</kbd></dt><dd>إعادة / ملء الشاشة</dd></div>
      </dl>
      <p class="pr-offline-note">يعمل العرض والصور اللي فتحتها دون اتصال بعد أول تحميل على الموقع المنشور.</p>
    </section>
  </div>`;

  $('#practicalHomeBtn').onclick = goHome;
  document.querySelectorAll('[data-practical-open]').forEach(button => {
    button.onclick = () => openPresentation(button.dataset.practicalOpen);
  });
  document.querySelectorAll('[data-practical-restart]').forEach(button => {
    button.onclick = () => openPresentation(button.dataset.practicalRestart, 0);
  });
  document.querySelectorAll('[data-practical-course]').forEach(button => {
    button.onclick = () => openCourse(button.dataset.practicalCourse);
  });
}

function practicalColorCode(code){
  const pattern = /(--[^\n]*|'(?:''|[^'\n])*'|"[^"\n]*"|\b(?:CREATE|DATABASE|GO|USE|TABLE|INT|PRIMARY|KEY|NVARCHAR|DECIMAL|DATE|NOT|NULL|REFERENCES|INSERT|INTO|VALUES|SELECT|FROM|WHERE|AND|ORDER|BY|DESC|DISTINCT|ALTER|ADD|DROP|COLUMN|UPDATE|SET|DELETE|Private|Sub|As|Object|EventArgs|Handles|End|Dim|Double|If|OrElse|Then|Return|ElseIf|Else|String|Do|Loop|While|For|Integer|To|Next)\b|\b\d+(?:\.\d+)?\b)/gi;
  let out = '', start = 0;
  for (const match of code.matchAll(pattern)){
    out += esc(code.slice(start, match.index));
    const value = match[0];
    const type = value.startsWith('--') ? 'comment'
      : value.startsWith('"') || value.startsWith("'") ? 'string'
        : /^\d/.test(value) ? 'number' : 'keyword';
    out += `<span class="pr-token-${type}">${esc(value)}</span>`;
    start = match.index + value.length;
  }
  return out + esc(code.slice(start));
}

function practicalModeLabel(slide){
  if (slide.photos) return 'من داخل البرنامج';
  if (slide.quiz) return 'اختبر فهمك';
  if (slide.demo) return 'جرّب بنفسك';
  if (slide.code) return 'الكود خطوة بخطوة';
  if (slide.kind === 'cover') return 'دليلك التفاعلي';
  if (slide.kind === 'end') return 'خلاصة وخطوات تالية';
  return 'افهم الفكرة';
}

function practicalProductTable(rows, distinct = false){
  return `<div class="pr-table-wrap"><table class="pr-table" aria-label="بيانات منتجات تعليمية">
    <thead><tr>${distinct ? '<th scope="col">producer</th>' : '<th scope="col">pid</th><th scope="col">pname</th><th scope="col">producer</th><th scope="col">price</th>'}</tr></thead>
    <tbody>${rows.map(row => distinct
      ? `<tr><td>${esc(row)}</td></tr>`
      : `<tr><td>${esc(row.pid)}</td><td>${esc(row.pname)}</td><td>${esc(row.producer)}</td><td>${esc(row.price)}</td></tr>`).join('')}</tbody>
  </table></div><span class="pr-table-count">${rows.length} ${rows.length === 1 ? 'سجل' : 'سجلات'}</span>`;
}

function practicalDemoHTML(type){
  if (type === 'table') return `<div class="pr-demo">${practicalProductTable(PRACTICAL_PRODUCT_ROWS)}</div>`;
  if (type === 'sql') return `<div class="pr-demo">
    <label class="pr-field">الاستعلام <select id="prSqlQuery" aria-label="اختر استعلامًا">
      <option value="all">كل المنتجات</option><option value="where">السعر أقل من 7000</option>
      <option value="and">Samsung وأقل من 10000</option><option value="sort">ترتيب السعر تنازليًا</option>
      <option value="distinct">الشركات دون تكرار</option>
    </select></label>
    <pre class="pr-code pr-demo-code" id="prSqlCode" tabindex="0" aria-label="كود الاستعلام الحالي"></pre>
    <div id="prSqlResult" aria-live="polite"></div>
    <small>محاكاة محددة الخيارات، لا اتصال بقاعدة فعلية · الأسعار تعليمية بالجنيه</small>
  </div>`;
  if (type === 'welcome') return `<div class="pr-demo">
    <p class="pr-demo-title">نموذج واجهة تعليمية</p><button class="pr-demo-btn" id="prWelcomeBtn" type="button">اضغط هنا</button>
    <output id="prWelcomeOut" aria-live="polite"></output>
  </div>`;
  if (type === 'calc') return `<div class="pr-demo">
    <div class="pr-form-row">
      <label class="pr-field">الرقم الأول <input id="prCalcA" type="number" value="12" step="any" inputmode="decimal"></label>
      <label class="pr-field">الرقم الثاني <input id="prCalcB" type="number" value="3" step="any" inputmode="decimal"></label>
      <label class="pr-field">العملية <select id="prCalcOp"><option>+</option><option>−</option><option>×</option><option>÷</option></select></label>
    </div>
    <button class="pr-demo-btn" id="prCalcRun" type="button">احسب</button><output id="prCalcResult" aria-live="polite"></output>
    <small>محاكاة في المتصفح لفكرة معمل Visual Basic.</small>
  </div>`;
  if (type === 'grade') return `<div class="pr-demo">
    <label class="pr-field">درجة من 100 <input id="prGradeInput" type="number" min="0" max="100" value="80" step="any" inputmode="decimal"></label>
    <button class="pr-demo-btn" id="prGradeRun" type="button">اعرض التقدير</button><output id="prGradeResult" aria-live="polite"></output>
    <small>حدود المعمل: 85 / 75 / 65 / 50.</small>
  </div>`;
  if (type === 'profile') return `<div class="pr-demo">
    <div class="pr-form-row">
      <label class="pr-field">الاسم <input id="prProfileName" placeholder="اسم تجريبي" maxlength="40" autocomplete="off"></label>
      <label class="pr-field">العنوان <input id="prProfileAddress" placeholder="عنوان تجريبي" maxlength="60" autocomplete="off"></label>
    </div>
    <div class="pr-form-row pr-date-row">
      <label class="pr-field">اليوم <select id="prProfileDay">${Array.from({length:31}, (_,i)=>`<option>${i+1}</option>`).join('')}</select></label>
      <label class="pr-field">الشهر <select id="prProfileMonth">${Array.from({length:12}, (_,i)=>`<option>${i+1}</option>`).join('')}</select></label>
      <label class="pr-field">السنة <select id="prProfileYear">${Array.from({length:101}, (_,i)=>`<option>${2023-i}</option>`).join('')}</select></label>
    </div>
    <button class="pr-demo-btn" id="prProfileRun" type="button">تحقق واعرض</button><output id="prProfileResult" aria-live="polite"></output>
    <small>لا تُحفظ البيانات ولا تُرسل · نطاق السنوات مطابق للمعمل 1923–2023.</small>
  </div>`;
  return '';
}

function bindPracticalDemo(type){
  if (type === 'sql'){
    const run = () => {
      const value = $('#prSqlQuery').value;
      let rows = PRACTICAL_PRODUCT_ROWS.slice();
      let code = 'SELECT * FROM product;';
      if (value === 'where'){
        rows = rows.filter(row => row.price < 7000);
        code = 'SELECT * FROM product WHERE price < 7000;';
      } else if (value === 'and'){
        rows = rows.filter(row => row.price < 10000 && row.producer === 'Samsung');
        code = "SELECT * FROM product\nWHERE producer = N'Samsung' AND price < 10000;";
      } else if (value === 'sort'){
        rows.sort((a,b) => b.price - a.price);
        code = 'SELECT * FROM product ORDER BY price DESC;';
      } else if (value === 'distinct'){
        rows = [...new Set(rows.map(row => row.producer))];
        code = 'SELECT DISTINCT producer FROM product;';
      }
      $('#prSqlCode').textContent = code;
      $('#prSqlResult').innerHTML = practicalProductTable(rows, value === 'distinct');
    };
    $('#prSqlQuery').onchange = run;
    run();
  } else if (type === 'welcome'){
    $('#prWelcomeBtn').onclick = () => { $('#prWelcomeOut').textContent = 'أهلًا بك في أول برنامج! هذا ناتج حدث Click.'; };
  } else if (type === 'calc'){
    $('#prCalcRun').onclick = () => {
      const av = $('#prCalcA').value, bv = $('#prCalcB').value;
      const a = Number(av), b = Number(bv), op = $('#prCalcOp').value;
      let message;
      if (av.trim() === '' || bv.trim() === '' || !Number.isFinite(a) || !Number.isFinite(b)) message = 'اكتب رقمين صالحين';
      else if (op === '÷' && b === 0) message = 'لا يمكن القسمة على صفر';
      else {
        const result = ({'+':()=>a+b, '−':()=>a-b, '×':()=>a*b, '÷':()=>a/b})[op]();
        message = 'الناتج: ' + Number(result.toFixed(10));
      }
      $('#prCalcResult').textContent = message;
    };
  } else if (type === 'grade'){
    $('#prGradeRun').onclick = () => {
      const value = $('#prGradeInput').value, number = Number(value);
      $('#prGradeResult').textContent = value === '' || !Number.isFinite(number) || number < 0 || number > 100
        ? 'اكتب درجة صالحة من 0 إلى 100'
        : number >= 85 ? 'امتياز' : number >= 75 ? 'جيد جدًا' : number >= 65 ? 'جيد' : number >= 50 ? 'مقبول' : 'راسب';
    };
  } else if (type === 'profile'){
    $('#prProfileRun').onclick = () => {
      const day = +$('#prProfileDay').value, month = +$('#prProfileMonth').value, year = +$('#prProfileYear').value;
      const date = new Date(year, month - 1, day);
      const name = $('#prProfileName').value.trim(), address = $('#prProfileAddress').value.trim();
      $('#prProfileResult').textContent = !name || !address ? 'أكمل الاسم والعنوان أولًا'
        : date.getDate() !== day || date.getMonth() !== month - 1 ? 'هذا التاريخ غير موجود؛ راجع اليوم والشهر'
          : `${name} | ${address} | ${day}/${month}/${year}`;
    };
  }
}

function practicalPhotoHTML(slide){
  return `<div class="pr-photo-layout">
    <figure class="pr-photo-figure">
      <button class="pr-shot-button" id="prOpenShot" type="button" aria-label="تكبير صورة البرنامج">
        <img id="prShotImg" alt="" decoding="async">
        <span class="pr-shot-zoom" aria-hidden="true">＋ تكبير</span>
      </button>
      <figcaption class="pr-photo-nav">
        <button class="ghost-btn" id="prPhotoPrev" type="button" aria-label="الصورة السابقة">→ السابقة</button>
        <span id="prPhotoCount" dir="ltr"></span>
        <button class="ghost-btn" id="prPhotoNext" type="button" aria-label="الصورة التالية">التالية ←</button>
      </figcaption>
    </figure>
    <aside class="pr-photo-steps" aria-label="خطوات التطبيق">
      ${slide.photoSteps.map((text, i) => `<p><b>${String(i+1).padStart(2,'0')}</b><span>${esc(text)}</span></p>`).join('')}
      <small>اضغط الصورة للتكبير · صور أصلية من ملفات المعمل</small>
    </aside>
  </div>`;
}

function updatePracticalPhoto(){
  const slide = practicalData[practical.deckId].slides[practical.idx];
  const photo = slide.photos[practical.shotIndex];
  const image = $('#prShotImg');
  image.src = photo.src;
  image.alt = 'واجهة البرنامج: ' + photo.label;
  image.width = photo.width;
  image.height = photo.height;
  $('#prPhotoCount').textContent = `${practical.shotIndex + 1} / ${slide.photos.length}`;
  $('#prPhotoPrev').disabled = practical.shotIndex === 0;
  $('#prPhotoNext').disabled = practical.shotIndex === slide.photos.length - 1;
  $('#prSource').textContent = 'صورة أصلية من ملف المعمل • ' + photo.label;
}

function goToPracticalPhoto(index){
  const slide = practicalData[practical.deckId]?.slides[practical.idx];
  if (!slide?.photos?.length) return false;
  const next = Math.min(slide.photos.length - 1, Math.max(0, index));
  if (next === practical.shotIndex) return false;
  practical.shotIndex = next;
  updatePracticalPhoto();
  if (practical.modal === 'zoom') updatePracticalZoomPhoto();
  return true;
}

function stepPracticalPhoto(delta){
  return goToPracticalPhoto(practical.shotIndex + delta);
}

function bindPracticalPhotos(){
  practical.shotIndex = 0;
  updatePracticalPhoto();
  $('#prPhotoPrev').onclick = () => stepPracticalPhoto(-1);
  $('#prPhotoNext').onclick = () => stepPracticalPhoto(1);
  $('#prOpenShot').onclick = openPracticalPhotoZoom;
}

function practicalQuizHTML(slide){
  const saved = practical.quizAnswers[practical.deckId]?.[practical.idx];
  const solved = !!saved?.solved;
  return `<section class="pr-quiz" aria-labelledby="prQuizQuestion">
    <span class="pr-quiz-kicker">سؤال سريع</span>
    <h2 id="prQuizQuestion">${esc(slide.quiz.question)}</h2>
    <div class="pr-answers" role="radiogroup" aria-labelledby="prQuizQuestion">
      ${slide.quiz.options.map((option, i) => {
        const chosen = saved?.choice === i;
        const correct = solved && i === slide.quiz.correct;
        const wrong = chosen && !solved && i !== slide.quiz.correct;
        return `<button class="pr-answer ${correct ? 'is-correct' : ''} ${wrong ? 'is-wrong' : ''}" type="button"
          role="radio" aria-checked="${chosen}" aria-disabled="${solved}" data-practical-answer="${i}">
          <span class="pr-answer-key" dir="ltr">0${i+1}</span><span>${esc(option)}</span>
          <span class="pr-answer-mark" aria-hidden="true">${correct ? '✓' : wrong ? '✕' : ''}</span>
        </button>`;
      }).join('')}
    </div>
    <p class="pr-feedback ${solved ? 'is-correct' : saved ? 'is-wrong' : ''}" id="prQuizFeedback" aria-live="polite">${saved
      ? esc(solved ? slide.quiz.explain : 'حاول مرة أخرى. فكّر في الفكرة الأساسية للشريحة.') : 'اختر إجابة لتعرف النتيجة فورًا.'}</p>
  </section>`;
}

function choosePracticalAnswer(choice){
  const slide = practicalData[practical.deckId].slides[practical.idx];
  if (!slide.quiz) return;
  const answers = practical.quizAnswers[practical.deckId] ||= {};
  if (answers[practical.idx]?.solved) return;
  const solved = choice === slide.quiz.correct;
  answers[practical.idx] = {choice, solved};
  const buttons = [...document.querySelectorAll('[data-practical-answer]')];
  buttons.forEach((button, index) => {
    const chosen = index === choice;
    button.classList.toggle('is-correct', solved && index === slide.quiz.correct);
    button.classList.toggle('is-wrong', chosen && !solved);
    button.setAttribute('aria-checked', String(chosen));
    button.setAttribute('aria-disabled', String(solved));
    $('.pr-answer-mark', button).textContent = solved && index === slide.quiz.correct ? '✓' : chosen && !solved ? '✕' : '';
  });
  const feedback = $('#prQuizFeedback');
  feedback.className = `pr-feedback ${solved ? 'is-correct' : 'is-wrong'}`;
  feedback.textContent = solved ? slide.quiz.explain : 'حاول مرة أخرى. فكّر في الفكرة الأساسية للشريحة.';
}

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
  } catch (error) {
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
