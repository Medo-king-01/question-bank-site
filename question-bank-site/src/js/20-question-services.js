/* Source module: 20-question-services
   Build order is declared in scripts/build_site.py. Shared top-level scope is intentional. */
/* ------------------------------------------------------------------ *
 * In-course search
 *
 * Scope is deliberately narrow: search only ever looks inside the course the
 * student is currently viewing. There is no global cross-course search -- the
 * question bank covers eight unrelated subjects, so a global hit list would mix
 * results the student cannot act on together.
 *
 * Matching is diacritic- and hamza-insensitive: Arabic text extracted from the
 * source PDFs varies between أ/ا/إ and drops or adds تشكيل, so a literal match
 * would miss most real queries.
 * ------------------------------------------------------------------ */
const AR_DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;   // تشكيل + تطويل
const AR_NORMALISE = {
  'أ':'ا', 'إ':'ا', 'آ':'ا', 'ٱ':'ا',
  'ى':'ي', 'ئ':'ي', 'ؤ':'و',
  'ة':'ه',
};
function normaliseArabic(text){
  return String(text || '')
    .toLowerCase()
    .replace(AR_DIACRITICS, '')
    .replace(/[أإآٱىئةؤ]/g, ch => AR_NORMALISE[ch] || ch)
    .replace(/\s+/g, ' ')
    .trim();
}

/* Every query token must appear somewhere in the question (AND semantics).
   Returns null when the question does not match, or a small object describing
   where the hits landed so the UI can highlight/rank them. */
function matchQuestion(item, tokens){
  const hay = {
    q: normaliseArabic(item.q),
    note: normaliseArabic(item.note),
    opts: item.opts.map(normaliseArabic),
  };
  let score = 0;
  for (const t of tokens){
    const inStem = hay.q.includes(t);
    const inOpt = hay.opts.some(o => o.includes(t));
    const inNote = hay.note.includes(t);
    if (!inStem && !inOpt && !inNote) return null;
    if (inStem) score += 3;
    else if (inOpt) score += 2;
    else score += 1;
  }
  return {score, inNote: tokens.every(t => hay.note.includes(t))};
}

/* Search one course's questions. `course` is the only scope -- by construction
   there is no way to ask this function for results from another course. */
function searchCourse(course, query){
  const tokens = normaliseArabic(query).split(' ').filter(Boolean);
  if (!course || !tokens.length) return [];
  const hits = [];
  for (const section of course.sections){
    for (const item of section.items){
      const m = matchQuestion(item, tokens);
      if (!m) continue;
      hits.push({item, section, score: m.score});
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return hits;
}
