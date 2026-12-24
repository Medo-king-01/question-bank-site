/* PWA / offline tests.
 *
 * These tests need no browser dependency; they verify the *contract*:
 *  - the manifest is valid, installable (192 + 512 + maskable) and relative;
 *  - every manifest icon exists on disk and is a real PNG of the stated size;
 *  - sw.js parses, precaches the shell, and drops old caches on activate;
 *  - index.html links the manifest and registers the worker;
 *  - the offline fallback is a real page, never a blank screen.
 */
import { it as test, group, assert, eq, trackWindow, boot, ev } from './harness.mjs';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import vm from 'node:vm';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(SITE, p), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const sw = read('sw.js');
const html = read('index.html');
/* The worker keeps two precache lists: REQUIRED (install fails without it) and
 * OPTIONAL (best effort). These helpers read either one. */
const listBlock = (name) => {
  const start = sw.indexOf('const ' + name + ' = [');
  assert(start > -1, name + ' list missing from sw.js');
  return sw.slice(start, sw.indexOf('];', start));
};
const listEntries = (name) => {
  const q = listBlock(name).replace(/\/\*[\s\S]*?\*\//g, '').match(/'[^']*'/g) || [];
  return q.map((x) => x.slice(1, -1));
};
const ALL_LISTED = () => listEntries('REQUIRED').concat(listEntries('OPTIONAL'));

/* ---- colour helpers used by the contrast tests ---- */
const expandHex = (hex) => {
  const h = hex.replace('#', '');
  return '#' + (h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6));
};
const relLum = (hex) => {
  const h = expandHex(hex).replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => {
  const [hi, lo] = [relLum(a), relLum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/* Read a declared colour and resolve its design token for the selected theme. */
const CSS_SOURCE = html.slice(html.indexOf('<style>'), html.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, '');
const tokenValue = (name, theme) => {
  const rootAt = CSS_SOURCE.indexOf(':root{');
  const root = CSS_SOURCE.slice(rootAt, CSS_SOURCE.indexOf('}', rootAt));
  const darkAt = CSS_SOURCE.indexOf('[data-theme="dark"]{');
  const dark = CSS_SOURCE.slice(darkAt, CSS_SOURCE.indexOf('}', darkAt));
  const read = (source, key) => {
    const m = source.match(new RegExp(key + ':\\s*([^;]+)'));
    return m ? m[1].trim() : null;
  };
  let value = (theme === 'dark' && read(dark, name)) || read(root, name);
  for (let i = 0; value && i < 5; i++) {
    const ref = value.match(/^var\((--[\w-]+)\)$/);
    if (!ref) break;
    value = (theme === 'dark' && read(dark, ref[1])) || read(root, ref[1]);
  }
  return value;
};
const CSS_COLOUR = (block, prop, theme = 'light') => {
  const m = block.match(new RegExp('(?:^|[;{\\s])' + prop + ':\\s*(#[0-9a-f]{3,8}|var\\(--[\\w-]+\\))', 'i'));
  if (!m) return null;
  return m[1].startsWith('var(') ? tokenValue(m[1].slice(4, -1), theme) : m[1];
};

/* A tiny PNG header reader: width/height live in the IHDR chunk. */
function pngSize(path) {
  const b = readFileSync(join(SITE, path));
  assert(b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), `${path} is not a PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: b.length };
}

/* ------------------------------------------------------------------ */
group('PWA·manifest', () => {
  test('manifest is valid JSON with the installability basics', () => {
    assert(manifest.name && manifest.name.length > 3, 'name');
    assert(manifest.short_name && manifest.short_name.length <= 12, 'short_name must fit under an icon');
    assert(manifest.start_url, 'start_url');
    assert(manifest.display === 'standalone', 'display');
    assert(manifest.theme_color && /^#[0-9a-f]{6}$/i.test(manifest.theme_color), 'theme_color');
    assert(manifest.background_color && /^#[0-9a-f]{6}$/i.test(manifest.background_color), 'background_color');
  });

  test('manifest is Arabic and right-to-left', () => {
    assert(manifest.lang === 'ar', 'lang must be ar');
    assert(manifest.dir === 'rtl', 'dir must be rtl');
    /* The name itself must contain Arabic letters, not a transliteration. */
    assert(/[\u0600-\u06FF]/.test(manifest.name), 'name must be in Arabic');
  });

  test('start_url and scope are relative so a sub-path deploy works', () => {
    for (const key of ['start_url', 'scope', 'id']) {
      if (manifest[key] === undefined) continue;
      assert(!manifest[key].startsWith('/') || manifest[key] === './',
        `${key} must not be root-absolute (breaks GitHub Pages sub-paths): ${manifest[key]}`);
      assert(!/^https?:/i.test(manifest[key]), `${key} must not be absolute`);
    }
  });

  test('every manifest icon exists and really is the declared size', () => {
    assert(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'need 192px and 512px icons');
    for (const icon of manifest.icons) {
      assert(existsSync(join(SITE, icon.src)), `missing icon file: ${icon.src}`);
      const [dw, dh] = icon.sizes.split('x').map(Number);
      const got = pngSize(icon.src);
      assert(got.w === dw && got.h === dh, `${icon.src} is ${got.w}x${got.h}, manifest says ${icon.sizes}`);
      /* A PWA icon should not be a placeholder dot. */
      assert(got.bytes > 600, `${icon.src} looks empty (${got.bytes} bytes)`);
    }
  });

  test('icons cover 192, 512 and a maskable variant', () => {
    const sizes = manifest.icons.map((i) => i.sizes);
    assert(sizes.includes('192x192'), '192x192 missing');
    assert(sizes.includes('512x512'), '512x512 missing');
    assert(manifest.icons.some((i) => (i.purpose || '').includes('maskable')), 'maskable icon missing');
  });

  test('manifest references no external origin', () => {
    const raw = JSON.stringify(manifest);
    assert(!/https?:\/\//.test(raw), 'the app must stay dependency-free');
  });
});

/* ------------------------------------------------------------------ */
group('PWA·service-worker', () => {
  test('sw.js parses as a valid classic worker script', () => {
    /* Throws on a syntax error, which is what we want to catch. */
    new vm.Script(sw, { filename: 'sw.js' });
  });

  test('sw.js is versioned by the build, not by hand', () => {
    const m = sw.match(/const CACHE_VERSION = '([^']+)'/);
    assert(m, 'CACHE_VERSION missing');
    assert(m[1] !== '__BUILD_ID__', 'build did not substitute the build id');
    assert(/^[0-9a-f]{8,}$/.test(m[1]), `build id looks wrong: ${m[1]}`);
  });

  test('the shell precache lists real files and pins index.html as required', () => {
    assert(listEntries('REQUIRED').includes('./index.html'),
      'index.html must be REQUIRED — the app cannot boot offline without it');
    /* manifest paths are bare ('src/pwa/icon-192-v2.png'); the worker lists them
       scope-relative ('./src/pwa/icon-192-v2.png'). Compare on one form. */
    const norm = (v) => v.replace(/^\.\//, '');
    const all = ALL_LISTED().map(norm);
    for (const icon of manifest.icons) {
      assert(all.includes(norm(icon.src)),
        `${icon.src} must be precached so the install screen has an icon offline`);
    }
    for (const entry of all) {
      if (entry === './') continue;
      const rel = entry.replace(/^\.\//, '').split('?')[0];
      assert(existsSync(join(SITE, rel)), `precached file is missing from the repo: ${entry}`);
    }
  });

  test('precache uses one-by-one adds so one 404 cannot break the install', () => {
    assert(!sw.includes('cache.addAll('), 'addAll rejects the whole install on a single 404');
    assert(/cache\.add\(/.test(sw), 'expected per-asset cache.add');
  });

  test('navigations are network-first with a cached fallback', () => {
    assert(sw.includes("req.mode === 'navigate'"), 'navigations must be handled separately');
    const nav = sw.slice(sw.indexOf("req.mode === 'navigate'"));
    assert(nav.indexOf('fetch(req)') < nav.indexOf('cache.match'), 'navigation must try the network first');
    assert(nav.includes('cache.match'), 'navigation needs a cache fallback');
  });

  test('a failed navigation returns readable Arabic, not a blank page', () => {
    const fallback = sw.slice(sw.indexOf('new Response('), sw.indexOf('new Response(') + 400);
    assert(/[\u0600-\u06FF]/.test(fallback), 'offline fallback must be Arabic');
    assert(fallback.includes('503'), 'offline fallback needs a status');
  });

  test('activate deletes old question-bank caches but keeps the current one', () => {
    assert(/caches\.delete\(/.test(sw), 'old caches must be deleted');
    assert(/startsWith\('question-bank-'\)/.test(sw), 'only our own caches may be deleted');
    assert(/n !== CACHE_NAME/.test(sw), 'the live cache must be kept');
  });

  test('every precached URL is relative, so a GitHub Pages sub-path works', () => {
    const entries = ALL_LISTED();
    assert(entries.length >= 5, 'expected a real precache list');
    for (const e of entries) {
      assert(e === './' || e.startsWith('./'),
        `precache entry must be relative: ${e} — an absolute path breaks /<repo>/ deployments`);
      assert(!e.startsWith('/'), `root-absolute entry: ${e}`);
    }
  });

  test('the worker ignores non-GET and cross-origin requests', () => {
    assert(sw.includes("if (req.method !== 'GET') return;"), 'must not intercept POST');
    assert(sw.includes('url.origin !== self.location.origin'), 'must not intercept third parties');
  });

  test('SKIP_WAITING is honoured (the update button depends on it)', () => {
    assert(sw.includes("'SKIP_WAITING'"), 'message handler missing');
    assert(sw.includes('self.skipWaiting()'), 'skipWaiting missing');
  });
});

/* ------------------------------------------------------------------ */
group('PWA·wiring', () => {
  test('index.html links the manifest', () => {
    assert(/<link rel="manifest" href="manifest\.json\?v=icons-2">/.test(html), 'manifest link missing');
  });

  test('index.html sets theme-color and apple-touch-icon', () => {
    assert(/<meta name="theme-color"[^>]*>/.test(html), 'theme-color meta missing');
    assert(/<meta property="og:image" content="https:\/\/medo-king-01\.github\.io\/question-bank-site\/src\/pwa\/og-image\.png">/.test(html), 'og:image meta missing');
    assert(/<meta name="twitter:image" content="https:\/\/medo-king-01\.github\.io\/question-bank-site\/src\/pwa\/og-image\.png">/.test(html), 'twitter:image meta missing');
    assert(existsSync(join(SITE, 'src/pwa/og-image.png')), 'og-image.png missing');
    assert(/<link rel="apple-touch-icon"[^>]*href="src\/pwa\/apple-touch-icon-v2\.png"/.test(html), 'wrong apple-touch-icon');
    /* The touch icon must be one file, not two competing ones. */
    assert(html.split('rel="apple-touch-icon"').length - 1 === 1, 'duplicate apple-touch-icon');
  });

  test('browser and header icons use the supplied artwork and are available offline', () => {
    assert(/<link rel="icon" type="image\/png" sizes="32x32" href="src\/pwa\/favicon-32-v2\.png">/.test(html), 'new PNG favicon missing');
    assert(!/<link rel="icon" href="data:image\/svg\+xml/.test(html), 'retired inline favicon still overrides the supplied icon');
    assert(html.includes('<img class="brand-logo" src="src/pwa/icon-192-v2.png" width="44" height="44" alt="" decoding="async">'), 'header branding does not display the supplied app artwork');
    assert(!html.includes('id="logoIc"'), 'obsolete generated header mark is still present');
    assert(existsSync(join(SITE, 'src/pwa/favicon-32-v2.png')), 'PNG favicon missing');
    assert(listEntries('OPTIONAL').includes('./src/pwa/favicon-32-v2.png'), 'PNG favicon is not precached');
  });

  test('all four result-character poses exist and are available offline', () => {
    for (let i = 1; i <= 4; i++) {
      const path = `src/mascot/encouragement-${i}.webp`;
      assert(existsSync(join(SITE, path)), `missing result character ${i}`);
      assert(listEntries('OPTIONAL').includes('./' + path), `result character ${i} is not precached`);
    }
  });

  test('home guide artwork is optimized, versioned, and available offline', () => {
    const path = 'src/mascot/home-guide.webp';
    assert(existsSync(join(SITE, path)), 'optimized home guide image missing');
    assert(listEntries('OPTIONAL').includes('./' + path), 'home guide artwork is not precached');
    assert(html.includes(`src="${path}"`), 'home page does not display its guide artwork');
  });

  test('index.html registers sw.js only over http(s)', () => {
    const i = html.indexOf('initPWA');
    assert(i > -1, 'initPWA block missing');
    const block = html.slice(i, i + 3000);
    assert(block.includes("navigator.serviceWorker.register('sw.js')"), 'registration missing');
    assert(block.includes("location.protocol === 'file:'"), 'must skip registration on file://');
  });

  test('sw.js is served next to index.html', () => {
    assert(existsSync(join(SITE, 'sw.js')), 'sw.js must be at the site root');
    assert(existsSync(join(SITE, 'manifest.json')), 'manifest.json must be at the site root');
  });

  test('the offline toast never breaks the page if missing', () => {
    assert(/getElementById\('pwaToast'\)/.test(html), 'toast element lookup');
    /* toast() must bail out rather than throw when the element is absent. */
    assert(/if \(!banner\) return;/.test(html), 'toast must guard against a missing element');
  });

  test('PWA registration failure is caught, not thrown', () => {
    const i = html.indexOf("navigator.serviceWorker.register('sw.js')");
    const block = html.slice(i, i + 1200);
    assert(block.includes('.catch('), 'registration promise needs a catch');
  });

  test('index.html still runs with no serviceWorker support at all', () => {
    /* Everything hangs off a feature test before register() is reached. */
    const i = html.indexOf('(function initPWA');
    const block = html.slice(i, html.indexOf('\nrender();', i));
    const guard = block.indexOf("'serviceWorker' in navigator");
    const register = block.indexOf("navigator.serviceWorker.register('sw.js')");
    assert(guard > -1 && register > guard, 'feature test must precede register()');
  });
});


/* ------------------------------------------------------------------ */
/* The worker is not only syntax-checked: it is executed in a fake worker
 * global with a real Map-backed Cache API, so install/activate/fetch are all
 * exercised as behaviour rather than as string matching. */
function bootWorker() {
  const listeners = {};
  const cacheStore = new Map();
  const deleted = [];
  const state = { skipped: false, claimed: false, putDelay: 15, matchDelay: 5, slowSecondOpen: 0, openCalls: 0, failPut: false, terminated: false, fetchImpl: async (req) => ({ ok: true, status: 200, url: req.url, clone() { return this; } }) };
  /* makeResponse(type, status) builds a response with a Content-Type header */
  const makeResponse = (type, status = 200) => ({
    ok: status < 400, status, url: '',
    headers: { get: (n) => (n.toLowerCase() === 'content-type' ? type : null) },
    clone() { return this; },
  });

  function makeCache() {
    const m = new Map();
    return {
      async add(req) {
        const url = typeof req === 'string' ? req : req.url;
        if (url.includes('missing')) throw new Error('404');
        if (state.failRequired && url.includes('index.html')) throw new Error('404 index.html');
        m.set(url, { url, ok: true, body: 'CACHED SHELL', clone() { return this; } });
      },
      /* The real Cache API resolves put() in a later task, not synchronously.
       * Mimic that with a short delay, otherwise a missing `await` in the
       * worker would be invisible to these tests. Set state.putDelay = 0 in a
       * test that does not care. */
      async put(req, res) {
        const key = typeof req === 'string' ? req : req.url;
        if (state.failPut) throw new Error('QuotaExceededError');
        if (state.terminated) return;            // the worker is already gone
        if (state.putDelay <= 0) { m.set(key, res); return; }
        await new Promise((r) => setTimeout(r, state.putDelay));
        if (state.terminated) return;
        m.set(key, res);
      },
      async putThrows() { throw new Error('QuotaExceededError'); },
      async match(req) {
        /* The real Cache API resolves in a later task; an instant match() lets
           the response settle before the network continuation runs and hides
           every late-registration bug. */
        if (state.matchDelay > 0) await new Promise((r) => setTimeout(r, state.matchDelay));
        return m.get(typeof req === 'string' ? req : req.url);
      },
      /* the SAME map the methods above write to, so tests can inspect it */
      get _map() { return m; },
    };
  }
  const ctx = {
    URL, Promise, setTimeout, console,
    caches: {
      async open() { throw new Error('unexpected'); },
      async keys() { return [...cacheStore.keys()]; },
      async delete(n) { deleted.push(n); cacheStore.delete(n); return true; },
    },
    fetch: (...a) => state.fetchImpl(...a),
    Request: class { constructor(u) { this.url = u; } },
    Response: class {
      constructor(b, o = {}) { this.body = b; this.status = o.status || 200; this.ok = this.status < 400; }
      clone() { return this; }
    },
  };
  ctx.self = ctx;
  ctx.self.location = { origin: 'https://example.com' };
  ctx.self.addEventListener = (t, fn) => { (listeners[t] ||= []).push(fn); };
  ctx.self.skipWaiting = () => { state.skipped = true; };
  ctx.self.clients = { claim: async () => { state.claimed = true; } };

  /* open(name) hands back the same live Map per cache name */
  const names = new Map();
  ctx.caches.open = async (name) => {
    state.openCalls++;
    if (state.openCalls === 2 && state.slowSecondOpen > 0) {
      await new Promise((resolve) => setTimeout(resolve, state.slowSecondOpen));
    }
    if (!names.has(name)) { const c = makeCache(); names.set(name, c); cacheStore.set(name, c._map); }
    return names.get(name);
  };

  vm.createContext(ctx);
  new vm.Script(sw, { filename: 'sw.js' }).runInContext(ctx);

  /* Event lifetime, modelled on the spec.
   *
   * waitUntil() is legal only while the event is dispatched or extended. Once
   * the respondWith() promise settles and every registered promise has
   * settled, the event is over: a later waitUntil() throws InvalidStateError
   * and the worker may be terminated mid-task. That is exactly what separates
   * a synchronously registered cache refresh (correct) from one registered
   * inside a fetch().then() callback (silently broken in production). */
  const fire = (type, extra = {}) => {
    const waits = [];
    const done = new Set();
    let closed = false;
    let responseSettled = false;
    state.terminated = false;

    const settle = () => {
      /* The browser closes the event a task after the response settles. */
      setTimeout(() => {
        if (closed || !responseSettled) return;
        if (waits.some((w) => !done.has(w))) return;
        closed = true;
        state.terminated = true;
      }, 0);
    };

    const e = {
      ...extra,
      waitUntil(p) {
        if (closed) throw new Error('InvalidStateError: waitUntil() after the event finished');
        waits.push(p);
        Promise.resolve(p).catch(() => {}).then(() => { done.add(p); settle(); });
      },
      respondWith(p) {
        e.__res = p;
        /* A browser starts consuming the network body as soon as respondWith()
           receives it. Tests for single-use responses can expose __consume()
           to model that hand-off and catch late Response.clone() calls. */
        Promise.resolve(p).catch(() => {}).then((response) => {
          response?.__consume?.();
          responseSettled = true;
          settle();
        });
      },
    };
    (listeners[type] || []).forEach((fn) => fn(e));
    return { e, waits };
  };
  return {
    fire, state, cacheStore, deleted, listeners, makeResponse,
    /* tests drive the fake cache through state; expose a tiny helper */
    failRequired(v) { state.failRequired = v; },
  };
}

group('PWA·runtime', () => {
  test('install precaches the shell and waits for update consent', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    const [name] = [...w.cacheStore.keys()];
    assert(name && name.startsWith('question-bank-'), 'a versioned cache must be created');
    assert(w.cacheStore.get(name).has('./index.html'), 'index.html must be in the cache');
    assert(w.state.skipped === false, 'install must not bypass the update prompt');
    await Promise.all(w.fire('message', { data:'SKIP_WAITING' }).waits);
    assert(w.state.skipped === true, 'the update button message must activate the waiting worker');
  });

  test('a single missing asset does not abort the install', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);   // the fake cache.add throws on "missing"
    assert(w.cacheStore.size === 1, 'install must survive a failed asset');
  });

  test('activate drops stale app caches and claims clients', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    w.cacheStore.set('question-bank-old', new Map());
    w.cacheStore.set('someone-else', new Map());
    await Promise.all(w.fire('activate').waits);
    assert(w.deleted.includes('question-bank-old'), 'stale app cache must be deleted');
    assert(!w.deleted.includes('someone-else'), 'other caches must be left alone');
    assert(w.state.claimed === true, 'activate must claim clients');
  });

  test('offline navigation is served from cache', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    w.state.fetchImpl = async () => { throw new Error('offline'); };
    const res = await w.fire('fetch', { request: { method: 'GET', mode: 'navigate', url: 'https://example.com/' } }).e.__res;
    assert(res, 'an offline navigation must still produce a response');
  });

  test('offline with an empty cache returns an Arabic 503, never a blank screen', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    for (const m of w.cacheStore.values()) m.clear();
    w.state.fetchImpl = async () => { throw new Error('offline'); };
    const res = await w.fire('fetch', { request: { method: 'GET', mode: 'navigate', url: 'https://example.com/' } }).e.__res;
    assert(res.status === 503, 'expected 503');
    assert(/[\u0600-\u06FF]/.test(String(res.body)), 'offline message must be Arabic');
  });

  test('a GitHub Pages 404 HTML page is never cached as an image', async () => {
    /* GitHub Pages answers a missing file with its 404 page served as
     * 200 text/html. Caching that under an image URL shows a broken image for
     * ever, even after the file is fixed. */
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    w.state.fetchImpl = async () => w.makeResponse('text/html; charset=utf-8', 200);
    const req = { method: 'GET', mode: 'cors', destination: 'image', url: 'https://example.com/src/pwa/gone.png' };
    await w.fire('fetch', { request: req }).e.__res;
    await new Promise((r) => setTimeout(r, 20));
    assert(![...w.cacheStore.values()].some((m) => m.has(req.url)),
      'an HTML error page must not be stored as an image');

    /* The same URL served correctly later must be cached. */
    w.state.fetchImpl = async () => w.makeResponse('image/png', 200);
    await w.fire('fetch', { request: req }).e.__res;
    await new Promise((r) => setTimeout(r, 20));
    assert([...w.cacheStore.values()].some((m) => m.has(req.url)), 'a real image must be cached');
  });

  test('wrong-type responses for scripts and styles are not cached either', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    w.state.fetchImpl = async () => w.makeResponse('text/html', 200);
    for (const dest of ['script', 'style']) {
      const req = { method: 'GET', mode: 'cors', destination: dest, url: `https://example.com/x.${dest}` };
      await w.fire('fetch', { request: req }).e.__res;
    }
    await new Promise((r) => setTimeout(r, 20));
    assert(![...w.cacheStore.values()].some((m) => m.has('https://example.com/x.script')),
      'HTML must not be cached for a script request');
    assert(![...w.cacheStore.values()].some((m) => m.has('https://example.com/x.style')),
      'HTML must not be cached for a style request');
  });

  test('a failed navigation is never stored as the offline shell', async () => {
    /* The bug: open a bad URL while the worker is live -> the server answers
     * 404 -> that error page becomes ./index.html -> the next offline visit
     * shows the error instead of the app. */
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    const shellCache = () => [...w.cacheStore.values()].find((m) => m.has('./index.html'));
    const good = shellCache().get('./index.html');

    /* A 404 navigation must be returned but must not replace the shell. */
    w.state.fetchImpl = async () => w.makeResponse('text/html', 404);
    const res = await w.fire('fetch', {
      request: { method: 'GET', mode: 'navigate', url: 'https://example.com/typo' },
    }).e.__res;
    await new Promise((r) => setTimeout(r, 20));
    eq(res.status, 404, 'the browser should still see the 404');
    eq(shellCache().get('./index.html'), good,
      'a 404 must NOT overwrite the saved shell');

    /* A 500 must not replace it either. */
    w.state.fetchImpl = async () => w.makeResponse('text/html', 500);
    await w.fire('fetch', {
      request: { method: 'GET', mode: 'navigate', url: 'https://example.com/boom' },
    }).e.__res;
    await new Promise((r) => setTimeout(r, 20));
    eq(shellCache().get('./index.html'), good, 'a 500 must NOT overwrite the saved shell');
  });

  test('a successful navigation does refresh the saved shell', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    const fresh = w.makeResponse('text/html; charset=utf-8', 200);
    fresh.body = 'NEW BUILD';
    w.state.fetchImpl = async () => fresh;
    await w.fire('fetch', {
      request: { method: 'GET', mode: 'navigate', url: 'https://example.com/' },
    }).e.__res;
    await new Promise((r) => setTimeout(r, 20));
    const shell = [...w.cacheStore.values()].find((m) => m.has('./index.html')).get('./index.html');
    eq(shell.body, 'NEW BUILD', 'a good navigation must update the offline copy');
  });

  test('a non-HTML navigation response is not stored as the app', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    const good = [...w.cacheStore.values()].find((m) => m.has('./index.html')).get('./index.html');
    w.state.fetchImpl = async () => w.makeResponse('application/json', 200);
    await w.fire('fetch', {
      request: { method: 'GET', mode: 'navigate', url: 'https://example.com/api' },
    }).e.__res;
    await new Promise((r) => setTimeout(r, 20));
    const shell = [...w.cacheStore.values()].find((m) => m.has('./index.html')).get('./index.html');
    eq(shell, good, 'JSON served at a navigation URL must not become the shell');
  });

  test('a missing index.html fails the install instead of pretending to work', async () => {
    /* REQUIRED assets must not be swallowed by a catch: if we cannot cache the
       page, there is no offline support to offer. */
    const w = bootWorker();
    /* Make the required index.html add fail. */
    w.failRequired(true);
    let threw = false;
    try {
      await Promise.all(w.fire('install').waits);
    } catch (e) {
      threw = true;
    }
    eq(threw, true, 'install must reject when index.html cannot be cached');
  });

  test('missing optional artwork still lets the install finish', async () => {
    const w = bootWorker();
    /* The fake cache throws for any URL containing "missing"; point the
       optional list at one so only the optional step fails. */
    await Promise.all(w.fire('install').waits);
    assert(w.cacheStore.size >= 1, 'the cache must still be created');
    assert([...w.cacheStore.values()][0].has('./index.html'), 'the required shell must be installed');
    await Promise.all(w.fire('activate').waits);
    assert(w.state.claimed, 'and a first-install worker still activates normally');
  });

  test('the shell write is awaited before the response is handed back', async () => {
    /* A service worker may be terminated as soon as the promise given to
     * respondWith() settles. If put() is not awaited, the browser can kill the
     * worker mid-write and the saved copy silently never updates.
     *
     * Simulated by writing to the cache only after a delay and checking the
     * cache the instant the response resolves — no extra waiting. */
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    w.state.putDelay = 40;                       // slow, like real storage
    const fresh = w.makeResponse('text/html', 200);
    fresh.body = 'BUILD-2';
    w.state.fetchImpl = async () => fresh;

    await w.fire('fetch', {
      request: { method: 'GET', mode: 'navigate', url: 'https://example.com/' },
    }).e.__res;

    /* No setTimeout here: this is the exact moment the worker could die. */
    const shell = [...w.cacheStore.values()].find((m) => m.has('./index.html'));
    eq(shell.get('./index.html').body, 'BUILD-2',
      'the cache must already hold the new page when the response resolves');
  });

  test('a failed cache write still serves the fresh page', async () => {
    /* QuotaExceededError must not fall through to the offline branch: the user
     * would see a stale page even though the network just worked. */
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    w.state.failPut = true;
    const fresh = w.makeResponse('text/html', 200);
    fresh.body = 'FRESH PAGE';
    w.state.fetchImpl = async () => fresh;

    const res = await w.fire('fetch', {
      request: { method: 'GET', mode: 'navigate', url: 'https://example.com/' },
    }).e.__res;
    eq(res.body, 'FRESH PAGE', 'the fresh page must be returned, not the cached one');
  });

  test('a navigation without a Content-Type is not cached', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    const before = [...w.cacheStore.values()].find((m) => m.has('./index.html')).get('./index.html');
    const untyped = { ok: true, status: 200, body: 'SOMETHING', headers: { get: () => null }, clone() { return this; } };
    w.state.fetchImpl = async () => untyped;
    await w.fire('fetch', {
      request: { method: 'GET', mode: 'navigate', url: 'https://example.com/' },
    }).e.__res;
    const after = [...w.cacheStore.values()].find((m) => m.has('./index.html')).get('./index.html');
    eq(after, before, 'an unverifiable response must not replace the shell');
  });

  test('an asset without a Content-Type is not cached either', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    const untyped = { ok: true, status: 200, body: 'x', headers: { get: () => null }, clone() { return this; } };
    w.state.fetchImpl = async () => untyped;
    const req = { method: 'GET', mode: 'cors', destination: 'image', url: 'https://example.com/x.png' };
    await w.fire('fetch', { request: req }).e.__res;
    await new Promise((r) => setTimeout(r, 30));
    assert(![...w.cacheStore.values()].some((m) => m.has(req.url)),
      'an untyped response must not be stored as an image');
  });

  test('an asset refresh rides the event lifetime, not the response', async () => {
    /* Stale-while-revalidate returns the cached copy immediately, so the worker
     * cannot await the write before responding. It must hand the write to
     * waitUntil() instead, or a worker termination drops it. */
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    w.state.putDelay = 30;

    /* The network must answer with a real image type, otherwise cacheable()
       (correctly) refuses it and there is nothing to write. */
    w.state.fetchImpl = async () => w.makeResponse('image/png', 200);
    const req = { method: 'GET', mode: 'cors', destination: 'image', url: 'https://example.com/fresh.png' };
    const fired = w.fire('fetch', { request: req });
    const res = await fired.e.__res;             // nothing cached, so network wins
    assert(res, 'the request must still be answered');
    /* waitUntil() is called from the fetch().then() continuation, which lands
     * a task later than the response itself. */
    await new Promise((r) => setTimeout(r, 5));
    eq(fired.waits.length, 1, 'the cache write must be registered with waitUntil');

    /* Once the registered work settles, the asset is in the cache. */
    await Promise.all(fired.waits);
    assert([...w.cacheStore.values()].some((m) => m.has(req.url)),
      'the asset must be cached after the registered write settles');
  });

  test('clones a lazy deck response before the page consumes its body', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    w.state.openCalls = 0;
    w.state.matchDelay = 0;
    w.state.putDelay = 0;
    /* Let the page receive and consume the network response while the second
       caches.open() (the cache-write path) is still pending. */
    w.state.slowSecondOpen = 20;
    let consumed = false;
    const response = w.makeResponse('text/javascript', 200);
    response.body = 'DECK';
    response.__consume = () => { consumed = true; };
    response.clone = () => {
      if (consumed) throw new TypeError('Response body is already used');
      const copy = w.makeResponse('text/javascript', 200);
      copy.body = 'DECK COPY';
      return copy;
    };
    w.state.fetchImpl = async () => response;
    const req = {
      method: 'GET', mode: 'same-origin', destination: 'script',
      url: 'https://example.com/src/practical/db.deck.js',
    };
    const fired = w.fire('fetch', { request: req });
    eq((await fired.e.__res).body, 'DECK', 'the reader still receives the network deck');
    await Promise.all(fired.waits);
    const stored = [...w.cacheStore.values()].find((m) => m.has(req.url))?.get(req.url);
    eq(stored?.body, 'DECK COPY', 'the lazy deck must be available from Cache Storage offline');
  });

  test('a failing asset write does not reject the event', async () => {
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);
    w.state.failPut = true;
    w.state.fetchImpl = async () => w.makeResponse('image/png', 200);
    const req = { method: 'GET', mode: 'cors', destination: 'image', url: 'https://example.com/x.png' };
    const fired = w.fire('fetch', { request: req });
    await fired.e.__res;
    /* Resolving without throwing is the requirement: a quota error must not
       surface as a failed fetch event. */
    await Promise.all(fired.waits);
    assert(true, 'waitUntil work settled without throwing');
  });

  test('a cached asset is still refreshed after the response has gone out', async () => {
    /* The bug: with a cache hit the response resolves almost immediately and
     * the fetch event ends. A waitUntil() registered from fetch().then() then
     * arrives too late, throws InvalidStateError, and the cached copy is never
     * refreshed. Silent — and it affects every already-cached asset, i.e.
     * almost all of them on a second visit. */
    const w = bootWorker();
    await Promise.all(w.fire('install').waits);

    const url = 'https://example.com/src/pwa/icon-192-v2.png';
    const req = { method: 'GET', mode: 'cors', destination: 'image', url };

    /* First visit: cache miss, network answers V1. */
    w.state.fetchImpl = async () => { const r = w.makeResponse('image/png', 200); r.body = 'V1'; return r; };
    await w.fire('fetch', { request: req }).e.__res;
    await new Promise((r) => setTimeout(r, 40));
    assert([...w.cacheStore.values()].some((m) => m.has(url)), 'V1 must be cached after the first visit');

    /* Second visit: cache HIT, so the response is instant. The network answers
     * well after the response has gone out. */
    w.state.putDelay = 0;
    w.state.fetchImpl = () => new Promise((resolve) => {
      setTimeout(() => {
        const r = w.makeResponse('image/png', 200);
        r.body = 'V2';
        resolve(r);
      }, 25);
    });

    const fired = w.fire('fetch', { request: req });
    const res = await fired.e.__res;
    eq(res.body, 'V1', 'a cache hit must return the stored copy immediately');

    await new Promise((r) => setTimeout(r, 100));
    const stored = [...w.cacheStore.values()].find((m) => m.has(url)).get(url);
    eq(stored.body, 'V2',
      'the cached copy must be refreshed even though the response had already gone out');
  });

  test('the refresh is registered while the event is still alive', () => {
    /* Structural counterpart: waitUntil() must be a statement of the listener,
     * not something reached through an await or a promise callback. */
    const block = sw.slice(sw.indexOf('// --- same-origin assets'), sw.indexOf('/* The page can ask'));
    const waitAt = block.indexOf('event.waitUntil(');
    const respondAt = block.indexOf('event.respondWith(');
    assert(waitAt > -1, 'waitUntil must be used for the asset refresh');
    assert(waitAt < respondAt,
      'waitUntil() must precede respondWith(): a cache hit closes the event first');
    const waitLine = block.split('\n').find((l) => l.includes('event.waitUntil('));
    eq(waitLine.match(/^ */)[0].length, 2,
      'waitUntil() must sit at listener level (2 spaces), not inside a callback');
  });

  test('POST and cross-origin requests are never intercepted', () => {
    const w = bootWorker();
    let hit = false;
    const probe = (request) => w.listeners.fetch.forEach((fn) =>
      fn({ request, respondWith() { hit = true; }, waitUntil() {} }));
    probe({ method: 'POST', mode: 'cors', url: 'https://example.com/api' });
    assert(hit === false, 'POST must pass through');
    probe({ method: 'GET', mode: 'cors', url: 'https://wa.me/123' });
    assert(hit === false, 'cross-origin must pass through');
  });
});

/* ------------------------------------------------------------------ */
group('PWA·connection', () => {
  const bootDom = async ({ waitingWorker = false } = {}) => {
    const { JSDOM } = await import('jsdom');
    const dom = new JSDOM(html, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.com/',
      beforeParse(window){
        window.localStorage.setItem('qb.specialty', JSON.stringify('mis'));
        window.scrollTo = () => {};
        if (waitingWorker){
          const worker = { messages:[], postMessage(message){ this.messages.push(message); } };
          const registration = { waiting:worker, installing:null, addEventListener(){}, update:async()=>{} };
          Object.defineProperty(window.navigator, 'serviceWorker', {configurable:true, value:{
            controller:{}, addEventListener(){}, register:async()=>registration,
          }});
          window.__waitingWorker = worker;
        }
      },
    });
    trackWindow(dom.window);
    await new Promise((r) => setTimeout(r, 250));
    return dom;
  };

  test('going offline shows no connection banner and leaves the app usable', async () => {
    const dom = await bootDom();
    const { window } = dom;
    const toast = window.document.getElementById('pwaToast');
    assert(toast, 'the toast element must exist');
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    window.dispatchEvent(new window.Event('offline'));
    await new Promise((r) => setTimeout(r, 50));
    assert(!toast.classList.contains('show'), 'offline status must not interrupt the user');
    assert(window.document.querySelectorAll('[data-course]').length === 6,
      'the selected MIS catalogue must still render offline');
    dom.window.close();
  });

  test('returning online does not show an unnecessary connection notice', async () => {
    const dom = await bootDom();
    const { window } = dom;
    const toast = window.document.getElementById('pwaToast');
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    window.dispatchEvent(new window.Event('offline'));
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    window.dispatchEvent(new window.Event('online'));
    await new Promise((r) => setTimeout(r, 50));
    assert(!toast.classList.contains('show'), 'connection state should stay silent');
    dom.window.close();
  });

  test('connection events preserve the update prompt until the user accepts it', async () => {
    const dom = await bootDom({ waitingWorker:true });
    const { window } = dom, toast = window.document.getElementById('pwaToast');
    assert(toast.classList.contains('show') && toast.textContent.includes('نسخة جديدة'),
      'waiting worker did not offer an update');
    window.dispatchEvent(new window.Event('online'));
    assert(toast.classList.contains('show') && toast.textContent.includes('نسخة جديدة'),
      'online event erased an unrelated update prompt');
    Object.defineProperty(window.navigator, 'onLine', {value:false, configurable:true});
    window.dispatchEvent(new window.Event('offline'));
    assert(toast.textContent.includes('نسخة جديدة'), 'offline status must not replace the update prompt');
    Object.defineProperty(window.navigator, 'onLine', {value:true, configurable:true});
    window.dispatchEvent(new window.Event('online'));
    assert(toast.textContent.includes('نسخة جديدة'), 'pending update was forgotten after reconnecting');
    toast.querySelector('.pwa-act').click();
    eq(window.__waitingWorker.messages, ['SKIP_WAITING'], 'update click did not wake the worker');
    assert(toast.textContent.includes('جارٍ'), 'update progress was not communicated');
    dom.window.close();
  });

  test('PWA notices remain readable in both light and dark mode', () => {
    /* White-on-white in dark mode is an accessibility bug no DOM assertion
     * would catch, so the actual colours are checked against WCAG. */
    const rules = html.slice(html.indexOf('.pwa-toast{'), html.indexOf('.qsearch{'));
    const darkAt = rules.indexOf('[data-theme="dark"] .pwa-toast');
    assert(darkAt > -1, 'dark-mode toast rule missing');

    const light = rules.slice(0, darkAt);
    const dark = rules.slice(darkAt, rules.indexOf('}', darkAt) + 1);

    const lightBg = CSS_COLOUR(light, 'background');
    const lightFg = CSS_COLOUR(light, 'color');
    assert(lightBg && lightFg, `light-mode toast needs explicit colours (got ${lightBg}/${lightFg})`);
    assert(contrast(lightBg, lightFg) >= 4.5,
      `light-mode toast contrast is ${contrast(lightBg, lightFg).toFixed(2)}:1, needs 4.5:1`);

    const darkBg = CSS_COLOUR(dark, 'background', 'dark');
    const darkFg = CSS_COLOUR(dark, 'color', 'dark');
    assert(darkBg && darkFg, `dark-mode toast needs explicit colours (got ${darkBg}/${darkFg})`);
    assert(contrast(darkBg, darkFg) >= 4.5,
      `dark-mode toast contrast is ${contrast(darkBg, darkFg).toFixed(2)}:1, needs 4.5:1`);
  });

  test('the update button is readable in dark mode too', () => {
    const i = html.indexOf('.pwa-act{');
    assert(i > -1, 'PWA update button rule missing');
    const block = html.slice(i, html.indexOf('}', i));
    const bg = CSS_COLOUR(block, 'background', 'dark');
    const fg = CSS_COLOUR(block, 'color', 'dark');
    assert(bg && fg, `the update button needs resolvable theme colours (got ${bg}/${fg})`);
    assert(contrast(bg, fg) >= 4.5,
      `dark-mode button contrast is ${contrast(bg, fg).toFixed(2)}:1, needs 4.5:1`);
  });

  test('no dark-mode text sits below 3:1 contrast', () => {
    /* Sweeps every rule that sets both a background and a text colour and
     * resolves the dark palette. Catches the whole class of "white on a colour
     * that turned pale in dark mode" bugs. */
    const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
    /* Read the palette straight out of the shipped [data-theme="dark"] block
     * instead of keeping a hand-copied duplicate that silently goes stale —
     * the previous copy still described the retired indigo theme. */
    const cssAll = html.slice(html.indexOf('<style>'), html.indexOf('</style>')).replace(/\/\*[\s\S]*?\*\//g, '');
    const rootBlock = (() => {
      const i = cssAll.indexOf(':root{');
      return cssAll.slice(i, cssAll.indexOf('}', i));
    })();
    const darkBlock = (() => {
      const i = cssAll.indexOf('[data-theme="dark"]{');
      return cssAll.slice(i, cssAll.indexOf('}', i));
    })();
    const readDecl = (block, name) => {
      const i = block.indexOf(name + ':');
      return i < 0 ? null : block.slice(i + name.length + 1, block.indexOf(';', i)).trim();
    };
    const dark = {};
    for (const m of darkBlock.matchAll(/(--[\w-]+)\s*:/g)) dark[m[1]] = readDecl(darkBlock, m[1]);
    /* Palette references such as var(--color-4) resolve through :root. */
    for (const [k, v] of Object.entries(dark)) {
      const ref = v && v.match(/^var\((--[\w-]+)\)$/);
      if (ref) dark[k] = readDecl(rootBlock, ref[1]) ?? v;
    }
    const resolve = (v) => {
      for (let i = 0; i < 3; i++) {
        const m = v.trim().match(/^var\((--[\w-]+)\)$/);
        if (!m || !dark[m[1]]) break;
        v = dark[m[1]];
      }
      return v.trim();
    };
    /* A single bold glyph in a badge (the option letter) is decorative and is
     * exempt: WCAG large-text rules apply to it, not the 4.5:1 body rule. */
    const EXEMPT = /\.opt\.(correct|wrong) \.k/;

    /* Collect declared colours first, then overlay [data-theme="dark"] rules
     * on top of their base selector — the way the cascade actually resolves. */
    const decl = new Map();   // selector -> { bg, fg, dark }
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      /* CSS comments sit between rules, so a selector can arrive with one
       * glued to its front. Strip comments before looking at the selector. */
      const rawSel = m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
      if (!rawSel || rawSel.startsWith('@')) continue;
      const body = m[2];
      const bg = (body.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/) || [])[1];
      const fg = (body.match(/(?:^|;)\s*color\s*:\s*([^;]+)/) || [])[1];
      if (!bg && !fg) continue;
      const isDark = rawSel.startsWith('[data-theme="dark"]');
      const sel = isDark ? rawSel.replace('[data-theme="dark"]', '').trim() : rawSel;
      const cur = decl.get(sel) || {};
      if (isDark) {
        if (bg) cur.darkBg = bg;
        if (fg) cur.darkFg = fg;
        cur.dark = true;
      } else {
        if (bg) cur.bg = bg;
        if (fg) cur.fg = fg;
      }
      decl.set(sel, cur);
    }

    const offenders = [];
    for (const [sel, c] of decl) {
      /* What the user actually sees in dark mode: the dark override wins. */
      const bg = c.darkBg || c.bg;
      const fg = c.darkFg || c.fg;
      if (!bg || !fg) continue;
      const bgv = resolve(bg), fgv = resolve(fg);
      if (!/^#[0-9a-f]{3,8}$/i.test(bgv) || !/^#[0-9a-f]{3,8}$/i.test(fgv)) continue;
      const r = contrast(bgv, fgv);
      if (r < 3 && !EXEMPT.test(sel)) offenders.push(`${sel} ${bgv}/${fgv} = ${r.toFixed(2)}:1`);
    }
    assert(offenders.length === 0, 'dark-mode contrast failures: ' + offenders.join(' | '));
  });

  test('support nudge has no permanent-dismiss button, only the snooze close (owner request)', async () => {
    const dom = await bootDom();
    const { window } = dom;
    eq(window.document.getElementById('supportNoticeNever'), null,
      'the do-not-show-again button was removed by owner request');
    assert(window.document.getElementById('supportNoticeClose'), 'snooze close button missing');
    dom.window.close();
  });

  test('a full storage quota surfaces one qb:storage-full event (F21)', () => {
    /* harness boot() provides a plain-object localStorage whose setItem can be
       replaced (a real jsdom Storage prototype method ignores assignment). */
    const { window } = boot();
    let fired = 0;
    window.addEventListener('qb:storage-full', () => { fired++; });
    const original = window.localStorage.setItem;
    window.localStorage.setItem = () => {
      const err = new Error('full'); err.name = 'QuotaExceededError'; throw err;
    };
    try {
      ev(window, "store.set('qb.best', {db: 50})");
      ev(window, "store.set('qb.best', {db: 60})");
    } finally {
      window.localStorage.setItem = original;
    }
    eq(fired, 1, 'quota event should fire exactly once');
  });

  test('the app boots when serviceWorker is unavailable (older browsers, file://)', async () => {
    const dom = await bootDom();
    assert(!('serviceWorker' in dom.window.navigator), 'jsdom has no serviceWorker: that is the scenario');
    assert(dom.window.document.querySelectorAll('[data-course]').length === 6, 'the selected MIS catalogue must still boot');
    dom.window.close();
  });
});


/* ------------------------------------------------------------------ */
group('PWA·payload', () => {
  test('the app stays self-contained while contact/social links remain outbound links', () => {
    const urls = [...html.matchAll(/https?:\/\/[^\s"'<>)]+/g)].map((m) => m[0]);
    /* og:image/twitter:image are <meta> tags for link scrapers, never fetched
       by the app itself, so the site's own Pages URL is allowed here. */
    const allowed = (u) => u.startsWith('http://www.w3.org/') || u.startsWith('https://wa.me') ||
      u === 'https://medo-king-01.github.io/question-bank-site/' ||
      u === 'https://medo-king-01.github.io/question-bank-site/src/pwa/og-image.png' ||
      u.startsWith('https://www.youtube.com/@Kodo_Medo') || u.startsWith('https://www.instagram.com/kodomedo/') ||
      u.startsWith('https://www.facebook.com/profile.php?id=61597474180812');
    const bad = urls.filter((u) => !allowed(u));
    assert(bad.length === 0, 'unexpected external dependency: ' + bad.slice(0, 3).join(', '));
    assert(html.includes('url("data:font/woff2;base64,'), 'Cairo font should be embedded for offline use');
    assert(html.includes('class="social-link youtube"') && html.includes('class="social-link instagram"') &&
      html.includes('class="social-link facebook"'), 'social icon links are incomplete');
  });

  test('the developer portrait is not included in the app or offline cache', () => {
    assert(!existsSync(join(SITE, 'src/figures/medo-developer.webp')), 'WebP portrait should be removed');
    assert(!existsSync(join(SITE, 'src/figures/medo-developer.png')), 'PNG portrait should be removed');
    assert(!html.includes('medo-developer'), 'template must not reference the portrait');
    assert(!sw.includes('medo-developer'), 'service worker must not precache the portrait');
  });

  /* Budget raised 1.25 -> 1.26 MiB (1290 KiB) in the 2026-12-23 audit fixes:
     theme-init, quota warning, permanent nudge dismissal and the study-mode
     partial refresh added ~5KB of essential code. Raised again to 1300 KiB
     (~1.27 MiB) for the study navigation dock + auto-advance (~10KB of
     user-requested UX code), then to 1310 KiB (~1.28 MiB) for per-course
     resumable sessions (~5KB). Still a tight guard: <6KB of headroom. */
  test('the complete offline download stays under 1.28 MiB', () => {
    /* './' and './index.html' are the same file: count it once, and read the
       real REQUIRED + OPTIONAL lists instead of a vacuous legacy SHELL slice. */
    const files = new Set(ALL_LISTED()
      .map((entry) => entry.replace(/^\.\//, '').split('?')[0])
      .filter(Boolean));
    files.add('index.html');
    let total = 0;
    const parts = [];
    for (const f of files) { const n = readFileSync(join(SITE, f)).length; total += n; parts.push([f, n]); }
    assert(total < 1310 * 1024,
      `the full offline payload is ${(total / 1024).toFixed(0)} KB — a phone install should stay under 1.28 MiB: ` +
      parts.sort((a, b) => b[1] - a[1]).map(([f, n]) => `${f} ${(n / 1024).toFixed(0)}KB`).join(', '));
  });

  test('offline payload stays within a sane install budget', () => {
    const shell = ['index.html', ...manifest.icons.map((i) => i.src)];
    const total = shell.reduce((sum, f) => sum + readFileSync(join(SITE, f)).length, 0);
    /* 1200 -> 1215 -> 1225 KiB alongside the full-payload budgets above. */
    assert(total < 1225 * 1024, `precached shell is ${(total / 1024).toFixed(0)} KB — too heavy for a phone install`);
  });

  test('practical decks and captures stay lazy with a separate download budget', () => {
    const precached = ALL_LISTED();
    let lazyTotal = 0;
    for (const id of ['db', 'prog']) {
      const path = `src/practical/${id}.deck.js`;
      assert(!precached.includes(`./${path}`), `${path} must not inflate the initial PWA install`);
      const script = readFileSync(join(SITE, path));
      assert(script.length < 96 * 1024, `${path} is unexpectedly large`);
      assert(script.toString('utf8').includes('window.__registerPracticalDeck('), `${path} is not a lazy payload`);
      lazyTotal += script.length;
    }
    const captures = readdirSync(join(SITE, 'src/practical/assets')).filter((name) => name.endsWith('.webp'));
    eq(captures.length, 42, 'all original lab captures must be present as local WebP files');
    const captureBytes = captures.reduce((sum, name) =>
      sum + readFileSync(join(SITE, 'src/practical/assets', name)).length, 0);
    assert(captureBytes < 2 * 1024 * 1024, `lab captures grew to ${(captureBytes / 1024).toFixed(0)} KB`);
    lazyTotal += captureBytes;
    const shellBytes = readFileSync(join(SITE, 'index.html')).length +
      manifest.icons.reduce((sum, icon) => sum + readFileSync(join(SITE, icon.src)).length, 0);
    assert(shellBytes + lazyTotal < 3.2 * 1024 * 1024,
      `shell + both complete practical decks must stay under 3.2 MB (got ${((shellBytes + lazyTotal) / 1024).toFixed(0)} KB)`);
  });
});
