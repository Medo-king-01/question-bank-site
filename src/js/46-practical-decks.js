/* Source module: 46-practical-decks
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional.
   Split from 45-practical.js in the 2026-12-23 audit (F20): deck cards, the
   department page, simulations, photos and per-slide quizzes. */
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

