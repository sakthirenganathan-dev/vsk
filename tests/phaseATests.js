'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const { query } = require('../src/config/db');

const ROOT = path.resolve(__dirname, '..');

function relLuminance(hex) {
  const clean = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const s = parseInt(clean.slice(i, i + 2), 16) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relLuminance(fgHex);
  const l2 = relLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function httpGet(port, reqPath = '/') {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method: 'GET' },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function makeMockElement(overrides = {}) {
  const classes = new Set();
  const listeners = new Map();
  const attrs = new Map();
  return {
    value: '',
    textContent: '',
    innerHTML: '',
    disabled: false,
    dataset: {},
    style: {},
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
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    trigger: (ev, eventObj = { preventDefault() {}, target: null }) => {
      for (const fn of listeners.get(ev) || []) {
        fn(eventObj);
      }
    },
    appendChild: () => {},
    querySelector: () => makeMockElement(),
    querySelectorAll: () => [],
    focus: () => {},
    scrollIntoView: () => {},
    ...overrides
  };
}

async function testUx01FooterAndDrawerFab() {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'css', 'style.css'), 'utf8');

  // body must be flex-column min-height: 100vh without bottom padding on body itself
  const bodyBlockMatch = css.match(/body\s*\{[\s\S]*?\}/);
  assert(bodyBlockMatch, 'body CSS rule missing');
  assert(bodyBlockMatch[0].includes('display: flex;'), 'body must use display: flex');
  assert(bodyBlockMatch[0].includes('flex-direction: column;'), 'body must use flex-direction: column');
  assert(bodyBlockMatch[0].includes('min-height: 100vh;'), 'body must use min-height: 100vh');
  assert(!/padding-bottom\s*:/.test(bodyBlockMatch[0]), 'body must not carry mobile padding-bottom directly');

  // footer pushes to bottom and carries mobile clearance inside dark background
  const footerMatch = css.match(/\.vks-footer\s*\{[\s\S]*?\}/);
  assert(footerMatch && footerMatch[0].includes('margin-top: auto;'), '.vks-footer must have margin-top: auto');
  assert(css.includes('padding-bottom: 88px;'), 'Mobile .vks-footer padding-bottom (88px) missing');
  assert(css.includes('body.page-menu .vks-footer'), 'Mobile menu footer clearance rule missing');
  assert(css.includes('padding-bottom: 168px;'), 'Mobile menu footer 168px padding-bottom missing');
  assert(css.includes('body.page-menu.vks-drawer-open .vks-floating-wa'), 'Drawer open FAB hide rule missing');

  // Test menu.js collapse event listener toggles vks-drawer-open on document.body
  const menuJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'menu.js'), 'utf8');
  const bodyEl = makeMockElement();
  const mobileCollapseEl = makeMockElement();
  const desktopListEl = makeMockElement();
  const mobileListEl = makeMockElement();
  const docListeners = new Map();

  const elementsById = {
    menuSearchInput: makeMockElement(),
    menuResultCount: makeMockElement(),
    menuEmptyState: makeMockElement(),
    resetMenuFiltersBtn: makeMockElement(),
    desktopSelectedList: desktopListEl,
    desktopSummaryCount: makeMockElement(),
    desktopEstimatedTotal: makeMockElement(),
    mobileSelectedList: mobileListEl,
    mobileSummaryCount: makeMockElement(),
    mobileEstimatedTotal: makeMockElement(),
    enquiryModal: makeMockElement(),
    mobileSelectedCollapse: mobileCollapseEl,
    enquirySuccessModal: makeMockElement(),
    menuEnquiryForm: makeMockElement(),
    enquiryFormAlert: makeMockElement(),
    submitEnquiryBtn: makeMockElement(),
    submitEnquiryLabel: makeMockElement(),
    modalSummaryItems: makeMockElement(),
    modalSummaryTotal: makeMockElement(),
    successEnquiryId: makeMockElement(),
    successEstimatedTotal: makeMockElement(),
    successWhatsAppLink: makeMockElement(),
    popupFallbackNotice: makeMockElement()
  };

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    document: {
      body: bodyEl,
      activeElement: null,
      addEventListener: (ev, fn) => {
        if (!docListeners.has(ev)) docListeners.set(ev, []);
        docListeners.get(ev).push(fn);
      },
      getElementById: (id) => elementsById[id] || makeMockElement(),
      querySelectorAll: () => [],
      querySelector: () => makeMockElement(),
      createElement: () => makeMockElement()
    },
    window: {
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      bootstrap: { Modal: { getOrCreateInstance: () => ({ show() {}, hide() {} }) } }
    }
  };
  sandbox.window.document = sandbox.document;
  vm.runInNewContext(menuJs, sandbox);

  for (const fn of docListeners.get('DOMContentLoaded') || []) fn();

  assert.strictEqual(bodyEl.classList.contains('vks-drawer-open'), false);
  mobileCollapseEl.trigger('show.bs.collapse');
  assert.strictEqual(bodyEl.classList.contains('vks-drawer-open'), true, 'show.bs.collapse must add vks-drawer-open');
  mobileCollapseEl.trigger('hidden.bs.collapse');
  assert.strictEqual(bodyEl.classList.contains('vks-drawer-open'), false, 'hidden.bs.collapse must remove vks-drawer-open');
  mobileCollapseEl.trigger('shown.bs.collapse');
  assert.strictEqual(bodyEl.classList.contains('vks-drawer-open'), true, 'shown.bs.collapse must ensure vks-drawer-open');
  mobileCollapseEl.trigger('hidden.bs.collapse');
  assert.strictEqual(bodyEl.classList.contains('vks-drawer-open'), false);
}

function testUx02ContrastAndTemplates() {
  // Verify exact WCAG AA contrast thresholds programmatically for the VKS Business Card Palette
  assert(contrastRatio('#2D4430', '#FFFFFF') >= 4.5);
  assert(contrastRatio('#2D4430', '#FAF8F4') >= 4.5);
  assert(contrastRatio('#C8320A', '#FFFFFF') >= 4.5);
  assert(contrastRatio('#C8320A', '#FAF8F4') >= 4.5);
  assert(contrastRatio('#C8320A', '#FFF2EC') >= 4.5);
  assert(contrastRatio('#8F5B00', '#FFFFFF') >= 4.5);
  assert(contrastRatio('#8F5B00', '#F8F9FA') >= 4.5);
  assert(contrastRatio('#F69E00', '#2D4430') >= 4.5);
  assert(contrastRatio('#F69E00', '#1E2E20') >= 4.5);

  // Client JS files must use vks-accent-text instead of text-danger for popup notice styling
  for (const jsRel of ['public/js/menu.js', 'public/js/quote.js', 'public/js/packages.js']) {
    const src = fs.readFileSync(path.join(ROOT, jsRel), 'utf8');
    assert(!src.includes("'text-danger'") && !src.includes('"text-danger"'), `${jsRel} still references text-danger`);
    assert(src.includes('vks-accent-text'), `${jsRel} should use vks-accent-text`);
  }

  // Review form uses accessible .vks-amber-icon instead of .text-warning on light buttons
  const reviewsEjs = fs.readFileSync(path.join(ROOT, 'src', 'views', 'public', 'reviews.ejs'), 'utf8');
  assert(!reviewsEjs.includes('text-warning'), 'reviews.ejs must not use low-contrast text-warning');
  assert(reviewsEjs.includes('vks-amber-icon'), 'reviews.ejs must use vks-amber-icon for star icons');

  // menu-form.ejs warning text uses accessible vks-maroon-text
  const menuFormEjs = fs.readFileSync(path.join(ROOT, 'src', 'views', 'admin', 'menu-form.ejs'), 'utf8');
  assert(!menuFormEjs.includes('text-warning'), 'admin/menu-form.ejs must not use text-warning on light card');
}

async function testPhaseARenderedPages() {
  const app = require('../server');
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = srv.address().port;

  try {
    // Public pages checks
    const homeRes = await httpGet(port, '/');
    assert.strictEqual(homeRes.status, 200);
    // UX-03: Home package CTAs link to /quote?package=<id> if active packages exist
    const activePkgs = await query("SELECT id FROM packages WHERE status = 'active' LIMIT 1");
    if (activePkgs.length > 0) {
      assert(/href="\/quote\?package=\d+"/.test(homeRes.body), 'Home package button must link to /quote?package=<id>');
    }
    assert(homeRes.body.includes('Quick chat on WhatsApp'), 'Home must label direct wa.me links as Quick chat on WhatsApp');
    assert(homeRes.body.includes('Need a custom menu proposal'), 'Home must show Quick chat hint');
    assert(!homeRes.body.includes('text-warning'), 'Home must not render low-contrast text-warning');

    for (const p of ['/services', '/contact', '/faq']) {
      const r = await httpGet(port, p);
      assert.strictEqual(r.status, 200, `${p} returned ${r.status}`);
      assert(r.body.includes('Quick chat on WhatsApp'), `${p} must label direct wa.me links as Quick chat on WhatsApp`);
      assert(r.body.includes('Need a custom menu proposal'), `${p} must include Quick chat hint`);
    }

    const menuRes = await httpGet(port, '/menu');
    assert.strictEqual(menuRes.status, 200);
    assert(menuRes.body.includes('<body class="page-menu">'), '/menu body must have page-menu class');
    assert(menuRes.body.includes('id="mobileSelectedCollapse"'), '/menu must preserve #mobileSelectedCollapse');
    assert(menuRes.body.includes('id="menuEnquiryForm"'), '/menu must preserve #menuEnquiryForm');
    assert(menuRes.body.includes('Enquire on WhatsApp'), '/menu must preserve Enquire on WhatsApp DB-saving button');
    assert(
      /class="[^"]*text-muted[^"]*"[^>]*id="desktopSummaryCount"/.test(menuRes.body),
      '/menu desktop summary count must be present'
    );
    assert(
      /class="[^"]*text-dark[^"]*"[^>]*id="mobileSummaryCount"/.test(menuRes.body),
      '/menu mobile summary count must be present'
    );
    assert(!menuRes.body.includes('text-warning'), '/menu must not use text-warning');

    const pkgRes = await httpGet(port, '/packages');
    assert.strictEqual(pkgRes.status, 200);
    assert(pkgRes.body.includes('id="packageEnquiryForm"'), '/packages must preserve #packageEnquiryForm');
    assert(pkgRes.body.includes('Enquire about this package'), '/packages must preserve DB-saving button label');
    assert(pkgRes.body.includes('Save &amp; Enquire on WhatsApp') || pkgRes.body.includes('Save & Enquire on WhatsApp'));
    assert(!pkgRes.body.includes('text-warning'), '/packages must not use text-warning');

    const quoteRes = await httpGet(port, '/quote');
    assert.strictEqual(quoteRes.status, 200);
    assert(quoteRes.body.includes('id="quoteEnquiryForm"'), '/quote must preserve #quoteEnquiryForm');
    assert(quoteRes.body.includes('Save Quote Request &amp; Open WhatsApp') || quoteRes.body.includes('Save Quote Request & Open WhatsApp'));

    const revRes = await httpGet(port, '/reviews');
    assert.strictEqual(revRes.status, 200);
    assert(!revRes.body.includes('text-warning'), '/reviews must not use low-contrast text-warning');
    assert(revRes.body.includes('vks-amber-icon'), '/reviews must use vks-amber-icon');

    // Admin views contrast verification (via app.render so ReAudit-4 login limiter bucket isn't hit)
    const formatInr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
    const baseAdminLocals = {
      siteSettings: { site_title: 'VKS Catering' },
      currentAdmin: { id: 1, name: 'Admin', role: 'owner' },
      pendingReviewsCount: 0,
      csrfToken: 'test-csrf',
      adminPath: '/admin/bookings',
      flash: null,
      pageTitle: 'Admin Test',
      baseUrl: 'http://127.0.0.1:3000',
      currentPath: '/admin',
      formatInr
    };
    const renderView = (viewName, locals) => new Promise((resolve, reject) => {
      app.render(viewName, { ...baseAdminLocals, ...locals }, (err, html) => {
        if (err) reject(err);
        else resolve(html);
      });
    });

    const menuFormHtml = await renderView('admin/menu-form', {
      adminPath: '/admin/menu',
      isEdit: false,
      item: { name: '', category_id: 1, description: '', price: '', is_veg: 1, meal_type: 'Lunch', status: 'active', sort_order: 1, image: '' },
      categories: [{ id: 1, name: 'Meals', status: 'active' }],
      mealTypes: ['Lunch'],
      returnQuery: '',
      formError: null
    });
    assert(!menuFormHtml.includes('text-warning'), '/admin/menu/new must not use text-warning on light card');
    assert(menuFormHtml.includes('vks-accent-text'), '/admin/menu/new must use vks-accent-text');

    const bookingsHtml = await renderView('admin/bookings', {
      bookings: [{
        id: 1,
        customer_name: 'Tester',
        customer_phone: '8124754600',
        event_date: new Date('2026-12-25'),
        location: 'Coimbatore',
        guests: 100,
        total_amount: 10000,
        advance_amount: 4000,
        balance_amount: 6000,
        status: 'confirmed'
      }],
      statuses: ['confirmed', 'completed', 'cancelled'],
      filters: { q: '', status: 'all', dateFrom: '', dateTo: '', page: 1 },
      pagination: { page: 1, total: 1, totalPages: 1 },
      sums: { totalAmount: 10000, advanceAmount: 4000, balanceAmount: 6000 }
    });
    assert(bookingsHtml.includes('vks-accent-text'), '/admin/bookings must use vks-accent-text for balance totals');
    assert(!bookingsHtml.includes('text-danger'), '/admin/bookings must replace text-danger on light card');

    for (const adminView of ['dashboard.ejs', 'menu.ejs', 'menu-form.ejs', 'package-form.ejs', 'enquiry-detail.ejs', 'booking-detail.ejs', 'bookings.ejs']) {
      const src = fs.readFileSync(path.join(ROOT, 'src', 'views', 'admin', adminView), 'utf8');
      assert(!/\btext-danger\b/.test(src.replace(/<span class="text-danger">\*<\/span>/g, '')), `${adminView} should not use text-danger for amounts or statuses on light backgrounds`);
    }
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
}

async function runPhaseATests() {
  await testUx01FooterAndDrawerFab();
  testUx02ContrastAndTemplates();
  await testPhaseARenderedPages();
  console.log('Phase A UI/UX checks (UX-01, UX-02, UX-03): OK');
}

module.exports = { runPhaseATests };
