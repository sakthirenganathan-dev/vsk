'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const express = require('express');
const { query } = require('../src/config/db');
const { getTodayIstDateString } = require('../src/controllers/enquiryController');

const ROOT = path.resolve(__dirname, '..');

function makeMockElement(initialValue = '') {
  const classes = new Set();
  const attrs = new Map();
  const listeners = new Map();
  const el = {
    value: initialValue,
    textContent: '',
    disabled: false,
    href: '#',
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) {
          classes.add(c);
        } else {
          classes.delete(c);
        }
      },
      contains: (c) => classes.has(c)
    },
    setAttribute: (k, v) => {
      attrs.set(k, String(v));
      if (k === 'href') el.href = String(v);
    },
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : (k === 'href' ? el.href : null)),
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    trigger: async (ev, eventObj = { preventDefault() {} }) => {
      for (const fn of listeners.get(ev) || []) {
        await fn(eventObj);
      }
    },
    querySelector: () => makeMockElement(),
    querySelectorAll: () => [],
    reset: () => {},
    scrollIntoView: () => {}
  };
  return el;
}

async function testPackagesJsErrorResponses() {
  const scriptSrc = fs.readFileSync(path.join(ROOT, 'public', 'js', 'packages.js'), 'utf8');
  const { pickClientTranslations } = require('../src/utils/i18n');

  const vksI18nMock = makeMockElement();
  vksI18nMock.textContent = JSON.stringify(pickClientTranslations('en', [
    'packages.modal.minNoteValue',
    'packages.modal.defaultSelected',
    'packages.modal.savingBtn',
    'packages.modal.submitBtn',
    'menu.modal.popupBlocked',
    'menu.modal.popupOpened',
    'forms.errors.checkDetails',
    'forms.errors.rateLimitPackage',
    'forms.errors.csrfExpired',
    'forms.errors.serverProblemPackage',
    'forms.errors.networkErrorEnquiry'
  ]));

  const elements = {
    vksI18n: vksI18nMock,
    packageEnquiryModal: makeMockElement(),
    packageSuccessModal: makeMockElement(),
    packageEnquiryForm: makeMockElement(),
    pkgIdInput: makeMockElement('1'),
    pkgSelectedTitle: makeMockElement(),
    pkgMinNote: makeMockElement(),
    pkgGuests: makeMockElement('75'),
    pkgFormAlert: makeMockElement(),
    pkgSubmitBtn: makeMockElement(),
    pkgSubmitLabel: makeMockElement('Save & Enquire on WhatsApp'),
    pkgSuccessId: makeMockElement(),
    pkgSuccessName: makeMockElement(),
    pkgSuccessWaLink: makeMockElement(),
    pkgPopupNotice: makeMockElement(),
    pkgName: makeMockElement('Tester'),
    pkgPhone: makeMockElement('9876543210'),
    pkgEventType: makeMockElement('Wedding'),
    pkgEventDate: makeMockElement('2027-01-20'),
    pkgLocation: makeMockElement('RS Puram'),
    pkgNotes: makeMockElement(''),
    pkgCompanyWebsite: makeMockElement('')
  };
  elements.pkgFormAlert.classList.add('d-none');

  let nextFetchImpl = null;
  let domReadyFn = null;
  const csrfMeta = makeMockElement();
  csrfMeta.setAttribute('content', 'mock-csrf');

  const sandbox = {
    console,
    setTimeout,
    URL,
    window: { bootstrap: null, open: () => null },
    document: {
      addEventListener: (ev, fn) => {
        if (ev === 'DOMContentLoaded') domReadyFn = fn;
      },
      getElementById: (id) => elements[id] || null,
      querySelector: (sel) => (sel === 'meta[name="csrf-token"]' ? csrfMeta : null),
      querySelectorAll: () => []
    },
    fetch: (...args) => nextFetchImpl(...args)
  };

  vm.runInNewContext(scriptSrc, sandbox);
  assert(typeof domReadyFn === 'function', 'packages.js must register DOMContentLoaded handler');
  domReadyFn();

  const htmlCases = [
    { status: 429, body: '<html><body>429 Too Many Requests</body></html>', expectMatch: /too many requests/i },
    { status: 403, body: '<html><body>403 Forbidden</body></html>', expectMatch: /session expired/i },
    { status: 502, body: '<html><body>502 Bad Gateway</body></html>', expectMatch: /server problem/i }
  ];

  for (const c of htmlCases) {
    nextFetchImpl = async () => ({
      ok: false,
      status: c.status,
      text: async () => c.body
    });
    await elements.packageEnquiryForm.trigger('submit', { preventDefault() {} });
    assert(!elements.pkgFormAlert.classList.contains('d-none'), `Status ${c.status}: alert must be shown`);
    assert(!/network error/i.test(elements.pkgFormAlert.textContent), `Status ${c.status}: must NOT show false Network error`);
    assert(c.expectMatch.test(elements.pkgFormAlert.textContent), `Status ${c.status}: unexpected message "${elements.pkgFormAlert.textContent}"`);
  }

  // Real network rejection still reports Network error
  nextFetchImpl = async () => { throw new TypeError('Failed to fetch'); };
  await elements.packageEnquiryForm.trigger('submit', { preventDefault() {} });
  assert(/network error/i.test(elements.pkgFormAlert.textContent), 'Actual fetch rejection should show Network error');

  console.log('PASS [ReAudit-1] public/js/packages.js safely handles 429, 403 & 502 HTML responses without false Network error');
}

async function testQuoteDoubleSubmitIncludesGuestsAndDetails(port) {
  const req = (method, reqPath, headers = {}, body = null) =>
    new Promise((resolve, reject) => {
      const r = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers }, (resp) => {
        let data = '';
        resp.on('data', (c) => { data += c; });
        resp.on('end', () => resolve({ status: resp.statusCode, headers: resp.headers, body: data }));
      });
      r.on('error', reject);
      if (body) r.write(body);
      r.end();
    });

  const pkgPage = await req('GET', '/packages');
  const cookie = (pkgPage.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
  const csrf = (pkgPage.body.match(/<meta name="csrf-token" content="([^"]+)"/) || [])[1];
  const phone = '9876599910';
  const eventDate = getTodayIstDateString();

  try {
    const basePayload = {
      name: 'Guest Count Tester',
      phone,
      event_type: 'Wedding',
      event_date: eventDate,
      location: 'RS Puram, Coimbatore',
      package_id: 1,
      source: 'package',
      notes: 'Traditional service'
    };

    const sub50 = await req('POST', '/api/quotes', {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Cookie: cookie,
      'x-csrf-token': csrf,
      'X-Forwarded-For': '198.51.105.1'
    }, JSON.stringify({ ...basePayload, guests: 50 }));

    const sub500 = await req('POST', '/api/quotes', {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Cookie: cookie,
      'x-csrf-token': csrf,
      'X-Forwarded-For': '198.51.105.2'
    }, JSON.stringify({ ...basePayload, guests: 500 }));

    const sub500Dup = await req('POST', '/api/quotes', {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Cookie: cookie,
      'x-csrf-token': csrf,
      'X-Forwarded-For': '198.51.105.3'
    }, JSON.stringify({ ...basePayload, guests: 500 }));

    assert.strictEqual(sub50.status, 201);
    assert.strictEqual(sub500.status, 201, 'Changed guest count (50 -> 500) must create a separate enquiry');
    assert.strictEqual(sub500Dup.status, 200, 'Truly identical repeat submit must return existing enquiry');

    const j50 = JSON.parse(sub50.body);
    const j500 = JSON.parse(sub500.body);
    const j500Dup = JSON.parse(sub500Dup.body);

    assert.notStrictEqual(j50.enquiryId, j500.enquiryId);
    assert.strictEqual(typeof j50.estimatedTotal, 'undefined', 'API must not expose estimatedTotal');
    assert.strictEqual(j500Dup.deduplicated, true);
    assert.strictEqual(j500Dup.enquiryId, j500.enquiryId);
    assert.strictEqual(j500Dup.whatsappUrl, j500.whatsappUrl);

    const rows = await query(
      'SELECT COUNT(*) AS cnt FROM enquiries e INNER JOIN customers c ON c.id = e.customer_id WHERE c.phone = ?',
      [phone]
    );
    assert.strictEqual(Number(rows[0].cnt), 2, 'Expected 2 enquiries (50 guests and 500 guests, deduplicating only exact repeat)');
    console.log('PASS [ReAudit-2] Quote/package double-submit distinguishes 50 vs 500 guests and deduplicates exact repeats');
  } finally {
    await query('DELETE e FROM enquiries e INNER JOIN customers c ON c.id = e.customer_id WHERE c.phone = ?', [phone]);
    await query('DELETE FROM customers WHERE phone = ?', [phone]);
  }
}

async function testApprovedReviewStatsOver50(port) {
  const reviewModel = require('../src/models/reviewModel');
  const req = (reqPath) =>
    new Promise((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port, path: reqPath }, (resp) => {
        let data = '';
        resp.on('data', (c) => { data += c; });
        resp.on('end', () => resolve({ status: resp.statusCode, body: data }));
      }).on('error', reject);
    });

  const insertedIds = [];
  try {
    // Seed 52 extra approved reviews (with alternating 4 & 5 stars) so total approved >= 55 (> 50)
    for (let i = 0; i < 52; i += 1) {
      const res = await query(
        'INSERT INTO reviews (customer_name, rating, review, status) VALUES (?, ?, ?, ?)',
        [`ReAudit Reviewer #${i + 1}`, i % 2 === 0 ? 5 : 4, 'Consistent taste and warm banana-leaf service for our family event.', 'approved']
      );
      insertedIds.push(res.insertId);
    }

    const stats = await reviewModel.getApprovedStats();
    assert(stats.totalReviews >= 55, `Expected >= 55 approved reviews, got ${stats.totalReviews}`);

    const [homeRes, revRes] = await Promise.all([req('/'), req('/reviews')]);
    assert.strictEqual(homeRes.status, 200);
    assert.strictEqual(revRes.status, 200);

    // Home shows summary with full count/average while keeping card count <= 3
    assert(homeRes.body.includes(`<strong>${stats.totalReviews}</strong> approved reviews`), 'Home must show full approved count');
    assert(homeRes.body.includes(`<strong>${stats.avgRating}</strong> / 5.0`), 'Home must show full average rating');

    // /reviews shows full total & avg while list stays <= 50
    assert(revRes.body.includes(`${stats.totalReviews} approved reviews`), '/reviews must show full approved count');
    assert(revRes.body.includes(`${stats.avgRating}</span>`), '/reviews must show full average rating');

    for (const label of ['Home', '/reviews']) {
      const html = label === 'Home' ? homeRes.body : revRes.body;
      const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
      assert(ldMatch, `${label}: missing JSON-LD`);
      const ld = JSON.parse(ldMatch[1]);
      assert(ld.aggregateRating, `${label}: JSON-LD must include aggregateRating`);
      assert.strictEqual(ld.aggregateRating.reviewCount, stats.totalReviews, `${label}: JSON-LD reviewCount mismatch`);
      assert.strictEqual(ld.aggregateRating.ratingValue, stats.avgRating, `${label}: JSON-LD ratingValue mismatch`);
    }

    console.log(`PASS [ReAudit-3] reviewModel.getApprovedStats() aggregates all ${stats.totalReviews} approved reviews across /reviews, Home & JSON-LD`);
  } finally {
    if (insertedIds.length > 0) {
      const ph = insertedIds.map(() => '?').join(', ');
      await query(`DELETE FROM reviews WHERE id IN (${ph})`, insertedIds);
    }
  }
}

async function testLogin429NextSanitized() {
  const { adminLoginLimiter } = require('../src/middleware/rateLimiter');
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(ROOT, 'src', 'views'));
  app.set('trust proxy', 1);
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => {
    res.locals.csrfToken = 'test-csrf';
    next();
  });
  app.post('/admin/login', adminLoginLimiter, (_req, res) => res.status(401).send('Invalid'));

  const s = await new Promise((resolve) => {
    const sv = app.listen(0, '127.0.0.1', () => resolve(sv));
  });
  const port = s.address().port;

  const postLogin = (nextVal) =>
    new Promise((resolve, reject) => {
      const body = new URLSearchParams({ email: 'a@b.com', password: 'wrong', next: nextVal }).toString();
      const r = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: '/admin/login',
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'X-Forwarded-For': '198.51.106.7'
          }
        },
        (resp) => {
          let d = '';
          resp.on('data', (c) => { d += c; });
          resp.on('end', () => resolve({ status: resp.statusCode, body: d }));
        }
      );
      r.on('error', reject);
      r.write(body);
      r.end();
    });

  try {
    for (let i = 0; i < 5; i += 1) {
      const r = await postLogin('https://evil.example');
      assert.strictEqual(r.status, 401);
    }
    const blocked = await postLogin('https://evil.example');
    assert.strictEqual(blocked.status, 429);
    assert(!blocked.body.includes('https://evil.example'), '429 login view must sanitize external nextUrl');
    assert(blocked.body.includes('name="next" value="/admin"'), '429 login view must fall back to /admin');
    console.log('PASS [ReAudit-4] adminLoginLimiter sanitizes nextUrl on 429 render');
  } finally {
    await new Promise((r) => s.close(r));
  }
}

function testAdminSocialPreviewHttpsOnly() {
  const adminJsSrc = fs.readFileSync(path.join(ROOT, 'public', 'js', 'admin.js'), 'utf8');

  const elements = {
    settingsForm: makeMockElement(),
    setInstagram: makeMockElement('https://instagram.com/vkscateringcbe'),
    prevIgLink: makeMockElement(),
    setFacebook: makeMockElement(''),
    prevFbLink: makeMockElement(),
    setYoutube: makeMockElement(''),
    prevYtLink: makeMockElement(),
    setGoogleMap: makeMockElement(''),
    prevMapLink: makeMockElement(),
    prevSocialWarn: makeMockElement()
  };
  elements.prevSocialWarn.classList.add('d-none');

  let domReadyFn = null;
  const sandbox = {
    console,
    URL,
    window: { bootstrap: null },
    document: {
      addEventListener: (ev, fn) => {
        if (ev === 'DOMContentLoaded') domReadyFn = fn;
      },
      getElementById: (id) => elements[id] || null,
      querySelectorAll: () => []
    }
  };

  vm.runInNewContext(adminJsSrc, sandbox);
  domReadyFn();

  // Valid https initial value
  assert.strictEqual(elements.prevIgLink.href, 'https://instagram.com/vkscateringcbe');
  assert(elements.prevSocialWarn.classList.contains('d-none'));

  // javascript:alert(1) rejected
  elements.setInstagram.value = 'javascript:alert(1)';
  elements.setInstagram.trigger('input');
  assert.strictEqual(elements.prevIgLink.href, '#', 'javascript: URL must collapse to #');
  assert(elements.prevIgLink.classList.contains('opacity-25'));
  assert(!elements.prevSocialWarn.classList.contains('d-none'), 'Warning must display for javascript: URL');

  // http:// rejected
  elements.setInstagram.value = 'http://instagram.com/vkscateringcbe';
  elements.setInstagram.trigger('input');
  assert.strictEqual(elements.prevIgLink.href, '#', 'http:// URL must collapse to #');
  assert(!elements.prevSocialWarn.classList.contains('d-none'), 'Warning must display for http:// URL');

  // Restore valid https:// hides warning
  elements.setInstagram.value = 'https://instagram.com/vkscateringcbe';
  elements.setInstagram.trigger('input');
  assert.strictEqual(elements.prevIgLink.href, 'https://instagram.com/vkscateringcbe');
  assert(elements.prevSocialWarn.classList.contains('d-none'), 'Warning must hide when valid https:// URL restored');

  console.log('PASS [ReAudit-5] admin.js settings live preview rejects javascript: and http://, allows only https:');
}

async function runReAuditFixTests() {
  await testPackagesJsErrorResponses();
  testAdminSocialPreviewHttpsOnly();
  await testLogin429NextSanitized();

  const app = require('../server');
  const prevTrustProxy = app.get('trust proxy');
  app.set('trust proxy', 1);
  const s = await new Promise((resolve) => {
    const sv = app.listen(0, '127.0.0.1', () => resolve(sv));
  });
  const port = s.address().port;
  try {
    await testQuoteDoubleSubmitIncludesGuestsAndDetails(port);
    await testApprovedReviewStatsOver50(port);
  } finally {
    app.set('trust proxy', prevTrustProxy);
    await new Promise((r) => s.close(r));
  }
}

module.exports = { runReAuditFixTests };
