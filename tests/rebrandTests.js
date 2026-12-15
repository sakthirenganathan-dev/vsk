'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const sharp = require('sharp');
const { normalizeSettingsIndianPhone } = require('../src/controllers/adminSettingsController');

const ROOT = path.resolve(__dirname, '..');

function walkFiles(dir, exts) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.includes(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function httpGet(port, reqPath = '/') {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method: 'GET' },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function testNoLegacyColorsRemain() {
  const files = [
    ...walkFiles(path.join(ROOT, 'public', 'css'), ['.css']),
    ...walkFiles(path.join(ROOT, 'src', 'views'), ['.ejs']),
    path.join(ROOT, 'public', 'favicon.svg'),
    path.join(ROOT, 'src', 'middleware', 'errorHandler.js')
  ];

  for (const filePath of files) {
    const text = fs.readFileSync(filePath, 'utf8');
    assert(!/#8B0000/i.test(text), `Legacy maroon #8B0000 found in ${filePath}`);
    assert(!/#FFD700/i.test(text), `Legacy gold #FFD700 found in ${filePath}`);
  }
}

async function testLogoFilesAndDimensions() {
  const expected = [
    ['logo-full.webp', 262, 173],
    ['logo-full-2x.webp', 524, 346],
    ['favicon.webp', 64, 64],
    ['apple-touch-icon.webp', 180, 180],
    ['og-image.webp', 1200, 630]
  ];

  for (const [name, expW, expH] of expected) {
    const fp = path.join(ROOT, 'public', 'images', name);
    assert(fs.existsSync(fp), `Missing branded image: public/images/${name}`);
    const meta = await sharp(fp).metadata();
    assert.strictEqual(meta.format, 'webp', `${name} must be WebP`);
    assert.strictEqual(meta.width, expW, `${name} width mismatch`);
    assert.strictEqual(meta.height, expH, `${name} height mismatch`);
  }

  assert(fs.existsSync(path.join(ROOT, 'public', 'favicon.ico')), 'Missing public/favicon.ico');
}

function testPhoneValidationHelpers() {
  assert.strictEqual(normalizeSettingsIndianPhone('8124754600'), '81247 54600');
  assert.strictEqual(normalizeSettingsIndianPhone('+91 73737 34339'), '73737 34339');
  assert.strictEqual(normalizeSettingsIndianPhone('06383756965'), '63837 56965');
  assert.strictEqual(normalizeSettingsIndianPhone('12345'), null);
  assert.strictEqual(normalizeSettingsIndianPhone('1234567890'), null);
}

async function testRenderedRebrandPages() {
  const app = require('../server');
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = srv.address().port;

  try {
    const home = await httpGet(port, '/');
    assert.strictEqual(home.status, 200);
    assert(home.body.includes('Delicious Moments, Perfectly Served'), 'Home must render new tagline');
    assert(!home.body.includes('Delicious Food, Memorable Moments'), 'Old tagline must not appear on Home');
    assert(home.body.includes('Premium Taste | Perfect Service | Memorable Events'), 'Footer must display business card motto');
    assert(home.body.includes('Premium Taste') && home.body.includes('Perfect Service') && home.body.includes('Memorable Events') && home.body.includes('Hygienic Food'));
    assert(!home.body.includes('Best Price'), 'Old "Best Price" badge must not appear');
    assert(home.body.includes('alt="VKS Catering logo"'));
    assert(home.body.includes('/images/logo-full.webp'));
    assert(home.body.includes('<meta name="theme-color" content="#2D4430">'));
    assert(home.body.includes('/images/og-image.webp'));

    for (const tel of ['tel:+918124754600', 'tel:+917373734339', 'tel:+916383756965']) {
      assert(home.body.includes(tel), `Footer missing ${tel} link`);
    }

    const contact = await httpGet(port, '/contact');
    assert.strictEqual(contact.status, 200);
    assert(contact.body.includes('Ondipudur, Coimbatore - 641016'));
    for (const tel of ['tel:+918124754600', 'tel:+917373734339', 'tel:+916383756965']) {
      assert(contact.body.includes(tel), `Contact page missing ${tel} link`);
    }

    const login = await httpGet(port, '/admin/login');
    assert.strictEqual(login.status, 200);
    assert(login.body.includes('/images/logo-full.webp') && login.body.includes('alt="VKS Catering logo"'));
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
}

async function runRebrandTests() {
  testNoLegacyColorsRemain();
  await testLogoFilesAndDimensions();
  testPhoneValidationHelpers();
  await testRenderedRebrandPages();
  console.log('Rebrand checks (no legacy hex, logo WebP dimensions, tagline, 3 tel: links, trust badges): OK');
}

module.exports = { runRebrandTests };
