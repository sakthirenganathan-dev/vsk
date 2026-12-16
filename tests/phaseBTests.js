'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const { query } = require('../src/config/db');

const ROOT = path.resolve(__dirname, '..');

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

function makeMockEl(overrides = {}) {
  const classes = new Set(overrides.initialClasses || []);
  const listeners = new Map();
  const attrs = new Map();
  const children = [];
  let _innerHTML = '';
  const el = {
    value: '',
    textContent: '',
    get innerHTML() { return _innerHTML; },
    set innerHTML(v) {
      _innerHTML = v;
      if (v === '') children.length = 0;
    },
    src: '',
    alt: '',
    disabled: false,
    dataset: {},
    style: {},
    focused: false,
    children,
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
    trigger: (ev, eventObj = { preventDefault() {}, target: el }) => {
      for (const fn of listeners.get(ev) || []) {
        fn(eventObj);
      }
    },
    appendChild: (c) => children.push(c),
    querySelector: () => makeMockEl(),
    querySelectorAll: () => [],
    focus: () => { el.focused = true; },
    scrollIntoView: () => {},
    ...overrides
  };
  return el;
}

function testUx04SearchClearAndTwoTapClearAll() {
  const menuJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'menu.js'), 'utf8');

  const searchInput = makeMockEl();
  const searchClearBtn = makeMockEl({ initialClasses: ['d-none'] });
  const clearBtnDesktop = makeMockEl({ textContent: 'Clear All', initialClasses: ['clear-selection-btn'] });
  const clearBtnMobile = makeMockEl({ textContent: 'Clear All', initialClasses: ['clear-selection-btn'] });
  const incBtn = makeMockEl({ dataset: { itemId: '1' } });
  const qtyInput = makeMockEl({ value: '0', dataset: { itemId: '1' } });
  const dishCol = makeMockEl({
    dataset: {
      itemId: '1',
      name: 'Chicken Biryani',
      category: 'lunch',
      veg: 'nonveg',
      search: 'chicken biryani lunch'
    }
  });

  const docListeners = new Map();
  let nextTimerId = 1;
  const timers = new Map();
  const fakeSetTimeout = (fn, ms) => {
    const id = nextTimerId++;
    timers.set(id, { fn, ms });
    return id;
  };
  const fakeClearTimeout = (id) => {
    timers.delete(id);
  };

  const { pickClientTranslations } = require('../src/utils/i18n');
  const vksI18nMock = makeMockEl();
  vksI18nMock.textContent = JSON.stringify(pickClientTranslations('en', [
    'menu.showingCount',
    'menu.sidebar.desktopZero',
    'menu.sidebar.desktopEmpty',
    'menu.sidebar.clearAll',
    'menu.sidebar.tapAgainClear',
    'menu.mobileBar.mobileZero',
    'menu.mobileBar.mobileEmpty',
    'menu.summary.oneDish',
    'menu.summary.manyDishes',
    'menu.summary.rowQty',
    'menu.summary.removeAria',
    'menu.modal.submitBtn',
    'menu.modal.savingBtn',
    'menu.modal.popupBlocked',
    'menu.modal.popupOpened',
    'forms.errors.selectDishFirst',
    'forms.errors.checkDetails',
    'forms.errors.rateLimitEnquiry',
    'forms.errors.csrfExpired',
    'forms.errors.serverUnavailable',
    'forms.errors.networkErrorEnquiry'
  ]));

  const elementsById = {
    vksI18n: vksI18nMock,
    menuSearchInput: searchInput,
    menuSearchClearBtn: searchClearBtn,
    menuResultCount: makeMockEl(),
    menuEmptyState: makeMockEl(),
    resetMenuFiltersBtn: makeMockEl(),
    desktopSelectedList: makeMockEl(),
    desktopSummaryCount: makeMockEl(),
    desktopEstimatedTotal: makeMockEl(),
    mobileSelectedList: makeMockEl(),
    mobileSummaryCount: makeMockEl(),
    mobileEstimatedTotal: makeMockEl(),
    enquiryModal: makeMockEl(),
    mobileSelectedCollapse: makeMockEl(),
    enquirySuccessModal: makeMockEl(),
    menuEnquiryForm: makeMockEl(),
    enquiryFormAlert: makeMockEl(),
    submitEnquiryBtn: makeMockEl(),
    submitEnquiryLabel: makeMockEl(),
    modalSummaryItems: makeMockEl(),
    modalSummaryTotal: makeMockEl(),
    successEnquiryId: makeMockEl(),
    successEstimatedTotal: makeMockEl(),
    successWhatsAppLink: makeMockEl(),
    popupFallbackNotice: makeMockEl()
  };

  const sandbox = {
    console,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    WeakMap,
    document: {
      body: makeMockEl(),
      activeElement: null,
      addEventListener: (ev, fn) => {
        if (!docListeners.has(ev)) docListeners.set(ev, []);
        docListeners.get(ev).push(fn);
      },
      getElementById: (id) => elementsById[id] || makeMockEl(),
      querySelectorAll: (sel) => {
        if (sel === '.menu-item-col') return [dishCol];
        if (sel === '.clear-selection-btn') return [clearBtnDesktop, clearBtnMobile];
        if (sel === '.step-inc') return [incBtn];
        if (sel === '.step-qty') return [qtyInput];
        return [];
      },
      querySelector: () => makeMockEl(),
      createElement: () => makeMockEl()
    },
    window: {
      sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      bootstrap: { Modal: { getOrCreateInstance: () => ({ show() {}, hide() {} }) } }
    }
  };
  sandbox.window.document = sandbox.document;
  vm.runInNewContext(menuJs, sandbox);
  for (const fn of docListeners.get('DOMContentLoaded') || []) fn();

  // Search clear button starts hidden, appears on input, clears + focuses on click
  assert.strictEqual(searchClearBtn.classList.contains('d-none'), true);
  searchInput.value = 'biryani';
  searchInput.trigger('input');
  assert.strictEqual(searchClearBtn.classList.contains('d-none'), false, 'Clear search button must appear when search has text');

  searchClearBtn.trigger('click');
  assert.strictEqual(searchInput.value, '');
  assert.strictEqual(searchClearBtn.classList.contains('d-none'), true);
  assert.strictEqual(searchInput.focused, true, 'Clear search button must return focus to #menuSearchInput');

  // Add item and test two-tap Clear All (with 3000ms auto-revert and confirmed double tap)
  incBtn.trigger('click');
  assert.strictEqual(elementsById.desktopSummaryCount.textContent, '1 dish (1 qty)');
  assert.strictEqual(clearBtnMobile.textContent, 'Clear All');

  // Tap 1 -> "Tap again to clear", item still kept
  clearBtnMobile.trigger('click');
  assert.strictEqual(clearBtnMobile.textContent, 'Tap again to clear');
  assert.strictEqual(elementsById.desktopSummaryCount.textContent, '1 dish (1 qty)');
  assert.strictEqual(timers.size, 1);
  const [firstTimerId, firstTimerObj] = Array.from(timers.entries())[0];
  assert.strictEqual(firstTimerObj.ms, 3000);

  // Let 3s timer fire without 2nd tap -> reverts back to "Clear All", item still kept
  firstTimerObj.fn();
  timers.delete(firstTimerId);
  assert.strictEqual(clearBtnMobile.textContent, 'Clear All');
  assert.strictEqual(elementsById.desktopSummaryCount.textContent, '1 dish (1 qty)');

  // Now tap twice rapidly -> clears selection and resets label
  clearBtnMobile.trigger('click');
  assert.strictEqual(clearBtnMobile.textContent, 'Tap again to clear');
  clearBtnMobile.trigger('click');
  assert.strictEqual(clearBtnMobile.textContent, 'Clear All');
  assert.strictEqual(elementsById.desktopSummaryCount.textContent, '0 items selected');
}

function testUx05AdminGalleryPreviewAndWarnings() {
  const adminJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'admin.js'), 'utf8');
  const galEjs = fs.readFileSync(path.join(ROOT, 'src', 'views', 'admin', 'gallery.ejs'), 'utf8');
  assert(galEjs.includes('id="galMultiFiles"') && galEjs.includes('name="images"') && galEjs.includes('multiple'));
  assert(galEjs.includes('id="galSelectionInfo"') && galEjs.includes('id="galSelectionWarn"') && galEjs.includes('id="galPreviewStrip"'));

  const galMultiFiles = makeMockEl({ files: [] });
  const galSelectionInfo = makeMockEl({ initialClasses: ['d-none'] });
  const galSelectionWarn = makeMockEl({ initialClasses: ['d-none'] });
  const galPreviewStrip = makeMockEl({ initialClasses: ['d-none'] });
  const captionInput = makeMockEl({ value: 'Wedding Muhurtham' });
  const categoryInput = makeMockEl({ value: 'Weddings' });

  const elementsById = {
    galMultiFiles,
    galSelectionInfo,
    galSelectionWarn,
    galPreviewStrip,
    galUploadCaption: captionInput,
    galUploadCategory: categoryInput
  };
  const docListeners = new Map();
  let revokedCount = 0;

  const sandbox = {
    console,
    URL: {
      createObjectURL: (f) => `blob://mock/${f.name}`,
      revokeObjectURL: () => { revokedCount += 1; }
    },
    document: {
      addEventListener: (ev, fn) => {
        if (!docListeners.has(ev)) docListeners.set(ev, []);
        docListeners.get(ev).push(fn);
      },
      getElementById: (id) => elementsById[id] || null,
      querySelectorAll: () => [],
      createElement: () => makeMockEl()
    },
    window: {}
  };
  sandbox.window.document = sandbox.document;
  vm.runInNewContext(adminJs, sandbox);
  for (const fn of docListeners.get('DOMContentLoaded') || []) fn();

  // Case 1: 11 valid files -> count & 11 thumbs shown, >10 warning shown, selection & caption/category untouched
  const elevenFiles = Array.from({ length: 11 }, (_, i) => ({
    name: `photo-${i + 1}.webp`,
    size: 120 * 1024,
    type: 'image/webp'
  }));
  galMultiFiles.files = elevenFiles;
  galMultiFiles.trigger('change');
  assert.strictEqual(galSelectionInfo.textContent, '11 files selected');
  assert.strictEqual(galSelectionInfo.classList.contains('d-none'), false);
  assert.strictEqual(galSelectionWarn.classList.contains('d-none'), false);
  assert(galSelectionWarn.textContent.includes('11 files') && galSelectionWarn.textContent.includes('10'));
  assert.strictEqual(galPreviewStrip.children.length, 11);
  assert.strictEqual(galMultiFiles.files.length, 11, 'Warning must never clear files');
  assert.strictEqual(captionInput.value, 'Wedding Muhurtham', 'Warning must never clear caption');
  assert.strictEqual(categoryInput.value, 'Weddings', 'Warning must never clear category');

  // Case 2: 1 oversized 3 MB file + 1 valid file -> >2MB warning shown, previous URLs revoked, selection kept
  const twoMixed = [
    { name: 'ok.jpg', size: 150 * 1024, type: 'image/jpeg' },
    { name: 'huge.png', size: 3 * 1024 * 1024, type: 'image/png' }
  ];
  galMultiFiles.files = twoMixed;
  galMultiFiles.trigger('change');
  assert(revokedCount >= 11, 'Old object URLs should be revoked cleanly on change');
  assert.strictEqual(galSelectionInfo.textContent, '2 files selected');
  assert.strictEqual(galSelectionWarn.classList.contains('d-none'), false);
  assert(galSelectionWarn.textContent.includes('huge.png') && galSelectionWarn.textContent.includes('2 MB'));
  assert.strictEqual(galPreviewStrip.children.length, 2);
  assert.strictEqual(galMultiFiles.files.length, 2);
}

function testUx06And11And12CssAndGalleryLive() {
  const styleCss = fs.readFileSync(path.join(ROOT, 'public', 'css', 'style.css'), 'utf8');
  const adminCss = fs.readFileSync(path.join(ROOT, 'public', 'css', 'admin.css'), 'utf8');

  // UX-11 mobile category horizontal scroll
  assert(styleCss.includes('.vks-cat-strip') && styleCss.includes('flex-wrap: nowrap !important;') && styleCss.includes('overflow-x: auto;'));

  // UX-06A tap targets >= 44x44px
  assert(styleCss.includes('.btn-close') && styleCss.includes('min-width: 44px;') && styleCss.includes('min-height: 44px;'));
  assert(styleCss.includes('.vks-tap-link') && styleCss.includes('min-width: 44px;') && styleCss.includes('min-height: 44px;'));
  assert(adminCss.includes('.vks-admin-table-wrap .btn'));

  // UX-12 stacked dish/package cells & wrapped action buttons on mobile <= 767.98px
  const mediaMatch = adminCss.match(/@media\s*\(max-width:\s*767\.98px\)\s*\{[\s\S]*\}/);
  assert(mediaMatch, 'admin.css mobile media query missing');
  assert(mediaMatch[0].includes('td[data-label="Dish"]'));
  assert(mediaMatch[0].includes('td[data-label="Package"]'));
  assert(mediaMatch[0].includes('td[data-label="Actions"]'));
  assert(mediaMatch[0].includes('justify-content: flex-start !important;'));

  // Dashboard (i) buttons & inline links
  const dashEjs = fs.readFileSync(path.join(ROOT, 'src', 'views', 'admin', 'dashboard.ejs'), 'utf8');
  assert(!dashEjs.includes('min-width:24px'), 'Dashboard info buttons must not be 24px');
  assert((dashEjs.match(/min-width:44px;min-height:44px;/g) || []).length >= 2, 'Dashboard info buttons must be 44x44px');
  assert(dashEjs.includes('vks-tap-link'), 'Dashboard inline links must use vks-tap-link');

  for (const backView of ['booking-detail.ejs', 'enquiry-detail.ejs', 'menu-form.ejs', 'package-form.ejs', 'login.ejs']) {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'views', 'admin', backView), 'utf8');
    assert(src.includes('vks-tap-link'), `${backView} back link must use vks-tap-link`);
  }

  // UX-06B gallery.js updates #galleryResultCount when filtering
  const galJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'gallery.js'), 'utf8');
  const countEl = makeMockEl();
  const catAll = makeMockEl({ dataset: { galleryCat: 'all' } });
  const catWed = makeMockEl({ dataset: { galleryCat: 'Weddings' } });
  const colWed = makeMockEl({ dataset: { category: 'Weddings' } });
  const colCorp = makeMockEl({ dataset: { category: 'Corporate' } });
  const docListeners = new Map();
  let visibleList = [colWed, colCorp];

  const sandbox = {
    console,
    document: {
      addEventListener: (ev, fn) => {
        if (!docListeners.has(ev)) docListeners.set(ev, []);
        docListeners.get(ev).push(fn);
      },
      getElementById: (id) => {
        if (id === 'vksI18n') {
          const { pickClientTranslations } = require('../src/utils/i18n');
          const el = makeMockEl();
          el.textContent = JSON.stringify(pickClientTranslations('en', ['gallery.showingCount', 'gallery.lightbox.imageAltFallback']));
          return el;
        }
        if (id === 'galleryResultCount') return countEl;
        if (id === 'galleryLightboxModal') return makeMockEl();
        return makeMockEl();
      },
      querySelectorAll: (sel) => {
        if (sel === '[data-gallery-cat]') return [catAll, catWed];
        if (sel === '.gallery-item-col') return visibleList;
        if (sel === '.gallery-item-col:not(.d-none) .vks-gallery-trigger') {
          return visibleList.filter((c) => !c.classList.contains('d-none'));
        }
        return [];
      }
    },
    window: { bootstrap: { Modal: { getOrCreateInstance: () => ({ show() {}, hide() {} }) } } }
  };
  sandbox.window.document = sandbox.document;
  vm.runInNewContext(galJs, sandbox);
  for (const fn of docListeners.get('DOMContentLoaded') || []) fn();

  assert.strictEqual(countEl.textContent, 'Showing 2 of 2 photos');
  catWed.trigger('click');
  assert.strictEqual(countEl.textContent, 'Showing 1 of 2 photos');
  catAll.trigger('click');
  assert.strictEqual(countEl.textContent, 'Showing 2 of 2 photos');
}

async function testPhaseBRenderedPages() {
  const app = require('../server');
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = srv.address().port;

  try {
    // UX-04 + UX-11 + UX-06B on /menu
    const menuRes = await httpGet(port, '/menu');
    assert.strictEqual(menuRes.status, 200);
    assert(menuRes.body.includes('id="menuSearchClearBtn"'));
    assert(menuRes.body.includes('class="d-flex flex-md-wrap gap-2 vks-cat-strip"'));
    assert(/id="menuResultCount"[^>]*aria-live="polite"[^>]*aria-atomic="true"/.test(menuRes.body));
    assert(/id="desktopSummaryCount"[^>]*aria-live="polite"[^>]*aria-atomic="true"/.test(menuRes.body));
    assert(/id="mobileSummaryCount"[^>]*aria-live="polite"[^>]*aria-atomic="true"/.test(menuRes.body));
    assert(/id="menuEmptyState"[^>]*aria-live="polite"[^>]*aria-atomic="true"/.test(menuRes.body));

    // UX-06B on /gallery
    const galRes = await httpGet(port, '/gallery');
    assert.strictEqual(galRes.status, 200);
    assert(/id="galleryResultCount"[^>]*aria-live="polite"[^>]*aria-atomic="true"/.test(galRes.body));
    assert(/id="lightboxCounter"[^>]*aria-live="polite"[^>]*aria-atomic="true"/.test(galRes.body));

    // UX-06B on /reviews: fieldset/legend and stars ordered 1..5 keeping #revStar1..5
    const revRes = await httpGet(port, '/reviews');
    assert.strictEqual(revRes.status, 200);
    assert(revRes.body.includes('<fieldset') && revRes.body.includes('<legend'));
    const idxList = [1, 2, 3, 4, 5].map((r) => revRes.body.indexOf(`id="revStar${r}"`));
    assert(idxList.every((i) => i > -1), 'All #revStar1..5 ids must exist');
    for (let i = 1; i < idxList.length; i++) {
      assert(idxList[i] > idxList[i - 1], `Expected revStar${i + 1} after revStar${i}`);
    }

    // UX-07A on / and /about
    const homeRes = await httpGet(port, '/');
    assert.strictEqual(homeRes.status, 200);
    assert(/src="\/images\/hero-feast\.webp"[^>]*fetchpriority="high"/.test(homeRes.body) || /fetchpriority="high"[^>]*src="\/images\/hero-feast\.webp"/.test(homeRes.body));
    const activePkgs = await query("SELECT id FROM packages WHERE status = 'active' LIMIT 1");
    if (activePkgs.length > 0) {
      assert(homeRes.body.includes('width="600"') && homeRes.body.includes('height="420"'));
      assert(!homeRes.body.includes('width="720"'));
    }

    const aboutRes = await httpGet(port, '/about');
    assert.strictEqual(aboutRes.status, 200);
    const aboutImgMatch = aboutRes.body.match(/<img[^>]*src="\/images\/about-kitchen\.webp"[^>]*>/);
    assert(aboutImgMatch && !aboutImgMatch[0].includes('loading="lazy"'), 'About above-the-fold image must not use loading="lazy"');
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
}

async function runPhaseBTests() {
  testUx04SearchClearAndTwoTapClearAll();
  testUx05AdminGalleryPreviewAndWarnings();
  testUx06And11And12CssAndGalleryLive();
  await testPhaseBRenderedPages();
  console.log('Phase B UI/UX checks (UX-04, UX-05, UX-06A, UX-06B, UX-07A, UX-11, UX-12): OK');
}

module.exports = { runPhaseBTests };
