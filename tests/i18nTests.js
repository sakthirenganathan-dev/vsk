'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { query } = require('../src/config/db');
const { LANGUAGES, DEFAULT_LANG } = require('../src/config/i18n');
const { translate, loadLocaleData, getNestedValue } = require('../src/utils/i18n');
const { ALLOWED_EVENT_TYPES } = require('../src/controllers/enquiryController');

const ROOT = path.resolve(__dirname, '..');

function flattenLocale(obj, prefix = '') {
  const entries = [];
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      entries.push(...flattenLocale(v, key));
    } else {
      entries.push([key, v]);
    }
  }
  return entries;
}

function httpReq(port, { method = 'GET', reqPath = '/', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8')
        });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function cookiePair(setCookieHeaders = []) {
  return setCookieHeaders.map((c) => c.split(';')[0]).join('; ');
}

function extractCsrf(html) {
  const m = html.match(/<meta name="csrf-token" content="([^"]+)"/);
  return m ? m[1] : '';
}

function getTodayIst() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function testLocaleFilesAndKeys() {
  const enData = loadLocaleData('en');
  const taData = loadLocaleData('ta');
  const enFlat = new Map(flattenLocale(enData));
  const taFlat = new Map(flattenLocale(taData));

  const missingInTa = [...enFlat.keys()].filter((k) => !taFlat.has(k));
  const extraInTa = [...taFlat.keys()].filter((k) => !enFlat.has(k));
  assert.deepStrictEqual(missingInTa, [], `Keys missing in ta.json: ${missingInTa.join(', ')}`);
  assert.deepStrictEqual(extraInTa, [], `Extra keys in ta.json not in en.json: ${extraInTa.join(', ')}`);

  for (const [k, v] of taFlat.entries()) {
    assert(typeof v === 'string' && v.trim().length > 0, `Empty Tamil value for key "${k}"`);
  }

  // Every event type value in ALLOWED_EVENT_TYPES must exist under eventTypes.<val>
  for (const ev of ALLOWED_EVENT_TYPES) {
    assert(enFlat.has(`eventTypes.${ev}`), `Missing eventTypes.${ev} in en.json`);
    assert(taFlat.has(`eventTypes.${ev}`), `Missing eventTypes.${ev} in ta.json`);
  }

  // Every t('...') key and i18nKeys entry in public/partial EJS must exist in en.json
  const viewDirs = [
    path.join(ROOT, 'src', 'views', 'public'),
    path.join(ROOT, 'src', 'views', 'partials')
  ];
  for (const dir of viewDirs) {
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.ejs') || file.startsWith('admin-')) continue;
      const src = fs.readFileSync(path.join(dir, file), 'utf8');
      const tMatches = [...src.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.]+)['"]/g)];
      for (const m of tMatches) {
        const key = m[1];
        if (key.endsWith('.')) continue; // Dynamic prefix such as 'eventTypes.' + et (verified separately)
        assert(
          typeof getNestedValue(enData, key) === 'string',
          `View ${file} references missing locale key "${key}"`
        );
      }
      const arrMatch = src.match(/i18nKeys:\s*\[([\s\S]*?)\]/);
      if (arrMatch) {
        const keysInArr = [...arrMatch[1].matchAll(/['"]([a-zA-Z0-9_.]+)['"]/g)];
        for (const km of keysInArr) {
          assert(
            typeof getNestedValue(enData, km[1]) === 'string',
            `View ${file} i18nKeys references missing key "${km[1]}"`
          );
        }
      }
    }
  }

  // Verify translation fallback behavior for missing keys
  const fallbackVal = translate('ta', '__nonexistent_key_check__');
  assert.strictEqual(fallbackVal, '__nonexistent_key_check__', 'Dev mode should return key when missing in all locales');

  // Verify dynamic config has Tamil fonts CSS & preload settings
  assert.strictEqual(LANGUAGES.en.preloadLatin, true);
  assert.strictEqual(LANGUAGES.ta.preloadLatin, false);
  assert(fs.existsSync(path.join(ROOT, 'public', LANGUAGES.ta.fontsCss)));
}

function testHeuristicNoHardcodedEnglish() {
  const ALLOWED_TEXT_FRAGMENTS = new Set([
    '404',
    '1 / 1',
    '#',
    '/',
    '-',
    '|',
    '+',
    '×',
    '—',
    '•'
  ]);

  const ejsDirs = [
    path.join(ROOT, 'src', 'views', 'public'),
    path.join(ROOT, 'src', 'views', 'partials')
  ];

  for (const dir of ejsDirs) {
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.ejs') || file.startsWith('admin-')) continue;
      const src = fs.readFileSync(path.join(dir, file), 'utf8');
      const stripped = src
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<%[\s\S]*?%>/g, ' ')
        .replace(/<[^>]+>/g, '\n')
        .replace(/&[a-zA-Z0-9#]+;/g, ' ');

      for (const rawLine of stripped.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || ALLOWED_TEXT_FRAGMENTS.has(line)) continue;
        // Flag any plain English word (3+ letters) outside EJS t() calls
        const match = line.match(/\b[A-Za-z]{3,}\b/);
        assert(!match, `Possible hardcoded visible English "${line}" in view ${file}`);
      }
    }
  }

  // Scan public client JS (excluding admin*.js) for visible multi-word English UI text literals
  const publicJsFiles = ['main.js', 'menu.js', 'packages.js', 'quote.js', 'reviews.js', 'gallery.js'];
  const ALLOWED_JS_PHRASES = new Set([
    'use strict',
    'VKS Catering',
    'application/json',
    'text/plain',
    'x-csrf-token',
    'noopener,noreferrer'
  ]);

  for (const jsFile of publicJsFiles) {
    const src = fs.readFileSync(path.join(ROOT, 'public', 'js', jsFile), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .replace(/\.className\s*=\s*(['"`])[^'"`\r\n]*\1/g, '.className = ""');
    const strLiterals = [...src.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\r\n])*)\1/g)];
    for (const m of strLiterals) {
      const val = m[2].trim();
      if (!val || ALLOWED_JS_PHRASES.has(val)) continue;
      // Ignore CSS classes, query selectors, HTML tags, URL paths, i18n keys, storage keys
      if (
        /^[a-z0-9_.-]+$/i.test(val) ||
        val.startsWith('/') ||
        val.startsWith('#') ||
        val.startsWith('.') ||
        val.startsWith('data:') ||
        val.includes('meta[') ||
        val.includes('input[') ||
        val.includes('[name=') ||
        val.includes('[data-') ||
        val.startsWith('<i class=') ||
        val.startsWith('vks_lang=') ||
        /^(flex-|d-|btn-|text-|bg-|fw-|border-|bi-|col-|row|py-|mb-|vks-|menu-item-col|gallery-item-col)/.test(val)
      ) {
        continue;
      }
      // Flag sentence-like multi-word English strings
      if (/\b[A-Za-z]{3,}\b\s+\b[A-Za-z]{2,}\b/.test(val)) {
        assert.fail(`Possible hardcoded multi-word English UI string "${val}" in public/js/${jsFile}`);
      }
    }
  }
}

async function testDualRoutesSeoLinksAndCookie(port) {
  const publicPaths = [
    '/',
    '/about',
    '/services',
    '/menu',
    '/packages',
    '/gallery',
    '/reviews',
    '/quote',
    '/contact',
    '/faq',
    '/privacy-policy',
    '/terms'
  ];

  for (const p of publicPaths) {
    const enPath = p;
    const taPath = p === '/' ? '/ta' : `/ta${p}`;

    const [enRes, taRes] = await Promise.all([
      httpReq(port, { reqPath: enPath }),
      httpReq(port, { reqPath: taPath })
    ]);

    assert.strictEqual(enRes.status, 200, `EN ${enPath} returned ${enRes.status}`);
    assert.strictEqual(taRes.status, 200, `TA ${taPath} returned ${taRes.status}`);

    assert(enRes.body.includes('<html lang="en"'), `EN ${enPath} missing <html lang="en"`);
    assert(taRes.body.includes('<html lang="ta"'), `TA ${taPath} missing <html lang="ta"`);

    // Assert NO English preload on Tamil, and fonts-ta.css loaded ONLY on Tamil
    assert(enRes.body.includes('/vendor/fonts/fonts.css'));
    assert(enRes.body.includes('rel="preload"'));
    assert(taRes.body.includes('/vendor/fonts/fonts-ta.css'));
    assert(!taRes.body.includes('rel="preload"'), `TA ${taPath} must not preload latin Poppins font`);

    // Assert every internal <a href="/..."> in Tamil HTML starts with /ta (excluding switcher/system/assets)
    const anchors = [...taRes.body.matchAll(/<a\b([^>]+)>/g)];
    for (const a of anchors) {
      const attrs = a[1];
      if (attrs.includes('data-lang-switch=')) continue;
      const hrefMatch = attrs.match(/\bhref="([^"]+)"/);
      if (!hrefMatch) continue;
      const href = hrefMatch[1];
      if (
        href.startsWith('#') ||
        href.startsWith('http://') ||
        href.startsWith('https://') ||
        href.startsWith('tel:') ||
        href.startsWith('mailto:') ||
        href.startsWith('/admin') ||
        href.startsWith('/api') ||
        href.startsWith('/uploads') ||
        href.startsWith('/css') ||
        href.startsWith('/js') ||
        href.startsWith('/images') ||
        href.startsWith('/vendor') ||
        href === '/sitemap.xml' ||
        href === '/robots.txt'
      ) {
        continue;
      }
      assert(href === '/ta' || href.startsWith('/ta/'), `Internal link "${href}" on Tamil page ${taPath} must be prefixed with /ta`);
    }
  }

  // Query string preserved in language switcher on /menu and /ta/menu
  const taMenuQ = await httpReq(port, { reqPath: '/ta/menu?diet=veg&src=hero' });
  const enMenuQ = await httpReq(port, { reqPath: '/menu?diet=veg&src=hero' });
  assert(taMenuQ.body.includes('href="/menu?diet=veg&amp;src=hero"') || taMenuQ.body.includes('href="/menu?diet=veg&src=hero"'),
    'Switcher on /ta/menu must link to /menu preserving query string');
  assert(enMenuQ.body.includes('href="/ta/menu?diet=veg&amp;src=hero"') || enMenuQ.body.includes('href="/ta/menu?diet=veg&src=hero"'),
    'Switcher on /menu must link to /ta/menu preserving query string');
  assert(taMenuQ.body.includes('lang="ta"') && taMenuQ.body.includes('aria-current="page"'));

  // Functional cookie vks_lang=ta set on /ta, and requesting / with Cookie: vks_lang=ta still stays English
  const taCookies = taMenuQ.headers['set-cookie'] || [];
  const vksLangCookie = taCookies.find((c) => c.startsWith('vks_lang=ta'));
  assert(vksLangCookie, 'Visiting /ta page must set vks_lang=ta cookie');
  assert(/SameSite=Lax/i.test(vksLangCookie), 'vks_lang cookie must have SameSite=Lax');

  const homeWithCookie = await httpReq(port, {
    reqPath: '/',
    headers: { Cookie: 'vks_lang=ta' }
  });
  assert.strictEqual(homeWithCookie.status, 200);
  assert(homeWithCookie.body.includes('<html lang="en"'), 'Requesting / with Cookie vks_lang=ta must still render English (never auto-redirect)');

  // SEO canonical, hreflang, og:locale, JSON-LD inLanguage on Home, Menu, Contact
  for (const pathBase of ['/', '/menu', '/contact']) {
    const enHtml = (await httpReq(port, { reqPath: pathBase })).body;
    const taHtml = (await httpReq(port, { reqPath: pathBase === '/' ? '/ta' : `/ta${pathBase}` })).body;

    const expectedEnSuffix = pathBase === '/' ? '/' : pathBase;
    const expectedTaSuffix = pathBase === '/' ? '/ta' : `/ta${pathBase}`;

    assert(new RegExp(`<link rel="canonical" href="[^"]*${expectedEnSuffix}">`).test(enHtml), `EN ${pathBase} canonical mismatch`);
    assert(new RegExp(`<link rel="canonical" href="[^"]*${expectedTaSuffix}">`).test(taHtml), `TA ${pathBase} canonical mismatch`);

    for (const html of [enHtml, taHtml]) {
      assert(html.includes('hreflang="en"'));
      assert(html.includes('hreflang="ta"'));
      assert(html.includes('hreflang="x-default"'));
    }

    assert(enHtml.includes('<meta property="og:locale" content="en_IN">'));
    assert(taHtml.includes('<meta property="og:locale" content="ta_IN">'));
    assert(taHtml.includes('<meta property="og:locale:alternate" content="en_IN">'));

    const ldEn = JSON.parse(enHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const ldTa = JSON.parse(taHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.strictEqual(ldEn.inLanguage, 'en-IN');
    assert.strictEqual(ldTa.inLanguage, 'ta-IN');
  }

  // Sitemap & Robots checks
  const sitemapRes = await httpReq(port, { reqPath: '/sitemap.xml' });
  assert.strictEqual(sitemapRes.status, 200);
  assert(sitemapRes.body.includes('/menu</loc>') && sitemapRes.body.includes('/ta/menu</loc>'), 'sitemap.xml must include both EN and TA routes');
  assert(sitemapRes.body.includes('xhtml:link rel="alternate" hreflang="ta"'));

  const robotsRes = await httpReq(port, { reqPath: '/robots.txt' });
  assert.strictEqual(robotsRes.status, 200);
  assert(!robotsRes.body.includes('Disallow: /ta'), 'robots.txt must not block /ta');

  // Tamil 404
  const ta404 = await httpReq(port, { reqPath: '/ta/nonexistent-test-page' });
  assert.strictEqual(ta404.status, 404);
  assert(ta404.body.includes('<html lang="ta"') && ta404.body.includes('பக்கம் கிடைக்கவில்லை'));
}

async function testTamilApiSubmissionsAndValidation(port) {
  const testPhone = '9876544601';
  const createdEnquiryIds = [];
  const createdReviewIds = [];

  try {
    const menuPage = await httpReq(port, { reqPath: '/ta/menu' });
    const cookie = cookiePair(menuPage.headers['set-cookie']);
    const csrf = extractCsrf(menuPage.body);
    assert(csrf.length > 0, 'CSRF token required on /ta/menu');

    // Validation error returns Tamil when lang='ta'
    const badMenu = await httpReq(port, {
      method: 'POST',
      reqPath: '/api/enquiries',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: cookie,
        'x-csrf-token': csrf,
        'X-Forwarded-For': '198.51.120.1'
      },
      body: JSON.stringify({
        lang: 'ta',
        name: 'A',
        phone: '12345',
        event_type: 'Wedding',
        event_date: getTodayIst(),
        location: 'Ondipudur',
        guests: 100,
        items: [{ menu_item_id: 6, quantity: 10 }]
      })
    });
    assert.strictEqual(badMenu.status, 400);
    const badMenuJson = JSON.parse(badMenu.body);
    assert(/[\u0B80-\u0BFF]/.test(badMenuJson.message), `Expected Tamil validation error, got "${badMenuJson.message}"`);

    // Valid menu enquiry from /ta/menu produces Tamil WhatsApp text
    const okMenu = await httpReq(port, {
      method: 'POST',
      reqPath: '/api/enquiries',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: cookie,
        'x-csrf-token': csrf,
        'X-Forwarded-For': '198.51.120.2'
      },
      body: JSON.stringify({
        lang: 'ta',
        name: 'Tamil Menu Tester',
        phone: testPhone,
        event_type: 'Wedding',
        event_date: getTodayIst(),
        location: 'Ondipudur, Coimbatore',
        guests: 150,
        notes: 'வாழை இலை விருந்து',
        items: [{ menu_item_id: 6, quantity: 150 }]
      })
    });
    assert.strictEqual(okMenu.status, 201, `Menu TA post returned ${okMenu.status}: ${okMenu.body}`);
    const okMenuJson = JSON.parse(okMenu.body);
    createdEnquiryIds.push(okMenuJson.enquiryId);
    const decodedMenuWa = decodeURIComponent(okMenuJson.whatsappUrl.split('?text=')[1]);
    assert(decodedMenuWa.includes('வணக்கம் VKS Catering'));
    assert(decodedMenuWa.includes(`விசாரணை #${okMenuJson.enquiryId}`));
    assert(decodedMenuWa.includes('உணவுகள்:'));
    assert(decodedMenuWa.includes('Veg Meals x 150'), 'Expected English snapshot Veg Meals x 150 in Tamil WA message');
    assert(decodedMenuWa.includes('விலைப்புள்ளி பகிரவும்.'));

    // Package & Quote submissions from Tamil
    const pkgPage = await httpReq(port, { reqPath: '/ta/packages', headers: { Cookie: cookie } });
    const pkgCsrf = extractCsrf(pkgPage.body) || csrf;
    const pkgCookie = cookiePair(pkgPage.headers['set-cookie']) || cookie;
    const okPkg = await httpReq(port, {
      method: 'POST',
      reqPath: '/api/quotes',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: pkgCookie,
        'x-csrf-token': pkgCsrf,
        'X-Forwarded-For': '198.51.120.3'
      },
      body: JSON.stringify({
        lang: 'ta',
        package_id: 1,
        name: 'Tamil Pkg Tester',
        phone: testPhone,
        event_type: 'Wedding',
        event_date: getTodayIst(),
        location: 'RS Puram',
        guests: 200,
        source: 'package'
      })
    });
    assert.strictEqual(okPkg.status, 201, `Package TA post returned ${okPkg.status}`);
    const okPkgJson = JSON.parse(okPkg.body);
    createdEnquiryIds.push(okPkgJson.enquiryId);
    const decodedPkgWa = decodeURIComponent(okPkgJson.whatsappUrl.split('?text=')[1]);
    assert(decodedPkgWa.includes(`விசாரணை #${okPkgJson.enquiryId}`));
    assert(decodedPkgWa.includes('தொகுப்பு: Kongu Heritage Veg Feast'), 'Expected English package name with Tamil label');
    assert(decodedPkgWa.includes('நிகழ்வு: திருமணம்'));

    const okQuote = await httpReq(port, {
      method: 'POST',
      reqPath: '/api/quotes',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: pkgCookie,
        'x-csrf-token': pkgCsrf,
        'X-Forwarded-For': '198.51.120.4'
      },
      body: JSON.stringify({
        lang: 'ta',
        name: 'Tamil Quote Tester',
        phone: testPhone,
        event_type: 'Corporate Event',
        event_date: getTodayIst(),
        location: 'Peelamedu',
        guests: 80,
        source: 'quote'
      })
    });
    assert.strictEqual(okQuote.status, 201, `Quote TA post returned ${okQuote.status}`);
    createdEnquiryIds.push(JSON.parse(okQuote.body).enquiryId);

    // Review validation + submission in Tamil
    const badRev = await httpReq(port, {
      method: 'POST',
      reqPath: '/api/reviews',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: pkgCookie,
        'x-csrf-token': pkgCsrf,
        'X-Forwarded-For': '198.51.120.5'
      },
      body: JSON.stringify({
        lang: 'ta',
        customer_name: 'K',
        rating: 5,
        review: 'short'
      })
    });
    assert.strictEqual(badRev.status, 400);
    assert(/[\u0B80-\u0BFF]/.test(JSON.parse(badRev.body).message), 'Review validation error must return Tamil');

    const okRev = await httpReq(port, {
      method: 'POST',
      reqPath: '/api/reviews',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: pkgCookie,
        'x-csrf-token': pkgCsrf,
        'X-Forwarded-For': '198.51.120.6'
      },
      body: JSON.stringify({
        lang: 'ta',
        customer_name: 'தமிழ் வாடிக்கையாளர்',
        rating: 5,
        review: 'சுவையான உணவு மற்றும் சிறப்பான நேரந்தவறாத சேவை.'
      })
    });
    assert.strictEqual(okRev.status, 201);
    const revJson = JSON.parse(okRev.body);
    assert(/[\u0B80-\u0BFF]/.test(revJson.message), 'Review success message must return Tamil');

    const [insertedRev] = await query(
      "SELECT id FROM reviews WHERE customer_name = 'தமிழ் வாடிக்கையாளர்' ORDER BY id DESC LIMIT 1"
    );
    if (insertedRev) createdReviewIds.push(insertedRev.id);
  } finally {
    if (createdEnquiryIds.length > 0) {
      const ph = createdEnquiryIds.map(() => '?').join(', ');
      await query(`DELETE FROM enquiry_items WHERE enquiry_id IN (${ph})`, createdEnquiryIds);
      await query(`DELETE FROM enquiries WHERE id IN (${ph})`, createdEnquiryIds);
    }
    await query('DELETE FROM customers WHERE phone = ?', [testPhone]);
    if (createdReviewIds.length > 0) {
      const ph = createdReviewIds.map(() => '?').join(', ');
      await query(`DELETE FROM reviews WHERE id IN (${ph})`, createdReviewIds);
    }
  }
}

async function runI18nTests() {
  testLocaleFilesAndKeys();
  testHeuristicNoHardcodedEnglish();

  const app = require('../server');
  const prevTrustProxy = app.get('trust proxy');
  app.set('trust proxy', 1);
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = srv.address().port;

  try {
    await testDualRoutesSeoLinksAndCookie(port);
    await testTamilApiSubmissionsAndValidation(port);
  } finally {
    app.set('trust proxy', prevTrustProxy);
    await new Promise((resolve) => srv.close(resolve));
  }

  console.log('i18n checks (locale parity, heuristic scan, /ta routes & links, SEO hreflang/sitemap, vks_lang cookie, Tamil API & WA): OK');
}

module.exports = { runI18nTests };
