'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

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

function testFontPreloadAndCssRules() {
  const fontsCss = fs.readFileSync(path.join(ROOT, 'public', 'vendor', 'fonts', 'fonts.css'), 'utf8');
  const expectedFontPath = '/vendor/fonts/poppins/files/poppins-latin-400-normal.woff2';
  assert(fontsCss.includes(expectedFontPath), 'fonts.css must reference poppins-latin-400-normal.woff2');
  assert(fs.existsSync(path.join(ROOT, 'public', expectedFontPath)), 'Preloaded WOFF2 file must exist in public/');

  const headEjs = fs.readFileSync(path.join(ROOT, 'src', 'views', 'partials', 'head.ejs'), 'utf8');
  const preloadTag = `<link rel="preload" href="${expectedFontPath}" as="font" type="font/woff2" crossorigin>`;
  assert(headEjs.includes(preloadTag), 'head.ejs must preload Poppins 400 latin WOFF2 with crossorigin');
  assert(headEjs.indexOf(preloadTag) < headEjs.indexOf('/vendor/fonts/fonts.css'), 'Preload link should precede fonts.css');

  const styleCss = fs.readFileSync(path.join(ROOT, 'public', 'css', 'style.css'), 'utf8');
  assert(!/\.vks-card:hover\b/.test(styleCss), 'Generic .vks-card:hover must be removed');
  assert(styleCss.includes('.vks-card-interactive:hover'), '.vks-card-interactive:hover rule required');

  const rmMatch = styleCss.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\}/);
  assert(rmMatch, '@media (prefers-reduced-motion: reduce) rule required');
  assert(rmMatch[0].includes('transition: none !important;'));
  assert(rmMatch[0].includes('animation: none !important;'));
  assert(rmMatch[0].includes('transform: none !important;'));
}

function testDeadPhase2PreviewRemoved() {
  assert.strictEqual(
    fs.existsSync(path.join(ROOT, 'src', 'views', 'public', 'phase2-preview.ejs')),
    false,
    'phase2-preview.ejs must be deleted'
  );
  for (const filePath of walkFiles(path.join(ROOT, 'src'), ['.js', '.ejs'])) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert(!content.includes('renderPhase2Preview'), `${filePath} still references renderPhase2Preview`);
    assert(!content.includes('phase2-preview'), `${filePath} still references phase2-preview`);
  }
}

async function testPhaseCRenderedPages() {
  const app = require('../server');
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = srv.address().port;

  try {
    const home = await httpGet(port, '/');
    assert.strictEqual(home.status, 200);
    assert(home.body.includes('rel="preload" href="/vendor/fonts/poppins/files/poppins-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin'));
    assert(home.body.includes('vks-card vks-card-interactive'));

    const menu = await httpGet(port, '/menu');
    assert.strictEqual(menu.status, 200);
    assert(menu.body.includes('vks-card p-3 p-md-4 mb-4'), 'Filter bar stays non-interactive .vks-card');
    assert(!menu.body.includes('vks-card-interactive p-3 p-md-4 mb-4'));
    assert(menu.body.includes('vks-card vks-card-interactive h-100 d-flex flex-column'));

    const pkg = await httpGet(port, '/packages');
    assert.strictEqual(pkg.status, 200);
    assert(pkg.body.includes('vks-card vks-card-interactive'));

    const gal = await httpGet(port, '/gallery');
    assert.strictEqual(gal.status, 200);
    assert(gal.body.includes('vks-card vks-card-interactive vks-gallery-trigger'));

    const svc = await httpGet(port, '/services');
    assert.strictEqual(svc.status, 200);
    assert(svc.body.includes('vks-card vks-card-interactive'));

    const quote = await httpGet(port, '/quote');
    assert.strictEqual(quote.status, 200);
    assert(!quote.body.includes('vks-card-interactive'), '/quote form/info cards must not lift on hover');

    const privacy = await httpGet(port, '/privacy-policy');
    assert.strictEqual(privacy.status, 200);
    assert(!privacy.body.includes('vks-card-interactive'), '/privacy-policy legal card must not lift on hover');
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
}

async function runPhaseCTests() {
  testFontPreloadAndCssRules();
  testDeadPhase2PreviewRemoved();
  await testPhaseCRenderedPages();
  console.log('Phase C UI/UX checks (preload, interactive cards, reduced motion, dead code removal): OK');
}

module.exports = { runPhaseCTests };
