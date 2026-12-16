'use strict';

const assert = require('assert');
const http = require('http');
const path = require('path');
const { spawnSync } = require('child_process');
const express = require('express');
const rateLimit = require('express-rate-limit');

const ROOT = path.resolve(__dirname, '..');

function runNodeEval(code, envOverrides = {}, input = undefined) {
  const env = { ...process.env, ...envOverrides };
  return spawnSync(process.execPath, ['-e', code], {
    cwd: ROOT,
    env,
    input,
    encoding: 'utf8'
  });
}

function runScript(relPath, envOverrides = {}, input = undefined) {
  const env = { ...process.env, ...envOverrides };
  return spawnSync(process.execPath, [path.join(ROOT, relPath)], {
    cwd: ROOT,
    env,
    input,
    encoding: 'utf8'
  });
}

function httpRequest(port, { method = 'GET', path: reqPath = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method, headers },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          resolve({ status: res.statusCode, headers: res.headers, body: data });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function testDbOutageErrorHandling() {
  const { errorHandler } = require('../src/middleware/errorHandler');
  const { withTransaction, pool } = require('../src/config/db');

  // 1) errorHandler renders cleanly when res.locals is completely empty (DB failed before loadSiteContext)
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(ROOT, 'src', 'views'));

  app.get('/sim-db-down', (_req, _res, next) => {
    const err = new Error('connect ECONNREFUSED 127.0.0.1:3306');
    err.code = 'ECONNREFUSED';
    err.sql = 'SELECT * FROM secret_table';
    next(err);
  });
  app.post('/api/sim-db-down', (_req, _res, next) => {
    const err = new Error('connect ECONNREFUSED 127.0.0.1:3306');
    err.code = 'ECONNREFUSED';
    next(err);
  });
  app.get('/sim-broken-view', (_req, res, next) => {
    // Force view engine failure by pointing views to non-existent folder on res.app override
    const origRender = res.render.bind(res);
    res.render = (_view, _locals, cb) => cb(new Error('View error'));
    const err = new Error('Simulated 500');
    try {
      next(err);
    } finally {
      // keep res.render mocked so errorHandler exercises standalone fallback HTML
      void origRender;
    }
  });
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  try {
    const htmlRes = await httpRequest(port, { path: '/sim-db-down' });
    assert.strictEqual(htmlRes.status, 503, 'HTML DB outage should return 503');
    assert(!htmlRes.body.includes('SELECT * FROM'), 'Error HTML must not leak SQL');
    assert(htmlRes.body.includes('VKS Catering'), 'Rendered error page includes fallback layout');

    const apiRes = await httpRequest(port, { method: 'POST', path: '/api/sim-db-down' });
    assert.strictEqual(apiRes.status, 503, 'API DB outage should return 503 JSON');
    const parsedApi = JSON.parse(apiRes.body);
    assert.strictEqual(parsedApi.ok, false);

    const fallbackRes = await httpRequest(port, { path: '/sim-broken-view' });
    assert.strictEqual(fallbackRes.status, 500);
    assert(fallbackRes.body.includes('Return Home'), 'Standalone HTML fallback should render cleanly');
  } finally {
    await new Promise((r) => server.close(r));
  }

  // 2) withTransaction preserves original error even if conn.rollback rejects
  const origGetConnection = pool.getConnection.bind(pool);
  pool.getConnection = async () => ({
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => { throw new Error('Rollback connection lost'); },
    release: () => {}
  });
  try {
    await assert.rejects(
      () => withTransaction(async () => { throw new Error('ORIGINAL_TX_ERROR'); }),
      (err) => err.message === 'ORIGINAL_TX_ERROR'
    );
  } finally {
    pool.getConnection = origGetConnection;
  }

  // 3) Full Express app pipeline DB outage + recovery check (/, /menu, /admin, POST /api/enquiries)
  const fullApp = require('../server');
  const appServer = await new Promise((resolve) => {
    const s = fullApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  const appPort = appServer.address().port;

  try {
    // Obtain valid session cookie + CSRF token before DB goes down
    const preMenu = await httpRequest(appPort, { path: '/menu' });
    assert.strictEqual(preMenu.status, 200, 'Pre-outage /menu must return 200');
    const cookieHeader = (preMenu.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
    const csrfMatch = preMenu.body.match(/<meta name="csrf-token" content="([^"]+)"/);
    const csrfToken = csrfMatch ? csrfMatch[1] : '';

    // Simulate MySQL84 going down across pool.execute / pool.query / pool.getConnection
    const origExecute = pool.execute.bind(pool);
    const origQuery = pool.query.bind(pool);
    const origGetConn = pool.getConnection.bind(pool);
    const makeDbErr = () => {
      const e = new Error('connect ECONNREFUSED 127.0.0.1:3306');
      e.code = 'ECONNREFUSED';
      return e;
    };
    pool.execute = async () => { throw makeDbErr(); };
    pool.query = async () => { throw makeDbErr(); };
    pool.getConnection = async () => { throw makeDbErr(); };

    try {
      for (const p of ['/', '/menu', '/admin']) {
        const res = await httpRequest(appPort, {
          path: p,
          headers: cookieHeader ? { Cookie: cookieHeader } : {}
        });
        assert.strictEqual(res.status, 503, `${p} during DB outage must return 503`);
        assert(!res.body.includes('node_modules') && !res.body.includes('E:\\vks'), `${p} error page must not leak file paths`);
      }

      const apiOutage = await httpRequest(appPort, {
        method: 'POST',
        path: '/api/enquiries',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Cookie: cookieHeader,
          'x-csrf-token': csrfToken
        },
        body: JSON.stringify({ name: 'Test' })
      });
      assert.strictEqual(apiOutage.status, 503, 'POST /api/enquiries during DB outage must return 503 JSON');
      assert.strictEqual(JSON.parse(apiOutage.body).ok, false);
    } finally {
      // Simulate MySQL84 recovering without restarting the Node process
      pool.execute = origExecute;
      pool.query = origQuery;
      pool.getConnection = origGetConn;
    }

    const recHome = await httpRequest(appPort, { path: '/' });
    const recMenu = await httpRequest(appPort, { path: '/menu' });
    const recAdmin = await httpRequest(appPort, { path: '/admin' });
    assert.strictEqual(recHome.status, 200, 'Home must recover to 200 without restart');
    assert.strictEqual(recMenu.status, 200, 'Menu must recover to 200 without restart');
    assert.strictEqual(recAdmin.status, 302, 'Admin must recover to 302 redirect to /admin/login');
  } finally {
    await new Promise((r) => appServer.close(r));
  }

  console.log('PASS [1] DB-outage-safe errorHandler, full app outage/recovery (/, /menu, /admin, /api/enquiries) & rollback guard');
}

async function testDbSetupSafety() {
  // 1) db:setup & db:seed-demo refuse in production
  const prodSetup = runScript('database/setup.js', { NODE_ENV: 'production' });
  assert.notStrictEqual(prodSetup.status, 0, 'db:setup must fail when NODE_ENV=production');
  assert(prodSetup.stderr.includes('Refusing to run db:setup'), 'db:setup must explain production refusal');

  const prodSeed = runScript('database/seedDemo.js', { NODE_ENV: 'production' });
  assert.notStrictEqual(prodSeed.status, 0, 'db:seed-demo must fail when NODE_ENV=production');
  assert(prodSeed.stderr.includes('Refusing to run db:seed-demo'), 'db:seed-demo must explain production refusal');

  // 2) In development, piping NO aborts setup cleanly
  const devAbort = runScript('database/setup.js', { NODE_ENV: 'development' }, 'NO\n');
  assert.strictEqual(devAbort.status, 0);
  assert(devAbort.stdout.includes('Type YES to confirm') && devAbort.stdout.includes('Aborted'), 'db:setup must require YES');

  // 3) Verify schemaRunner + seedDemo (with YES) preserve modified dish name & whatsapp_number
  const { query } = require('../src/config/db');
  const [origItem] = await query('SELECT id, name FROM menu_items WHERE id = 1');
  const [origWa] = await query('SELECT value FROM settings WHERE `key` = ?', ['whatsapp_number']);

  assert(origItem && origWa, 'Expected seeded menu item #1 and whatsapp_number for overwrite check');

  try {
    await query('UPDATE menu_items SET name = ? WHERE id = 1', ['Custom Dish Override Name']);
    await query('UPDATE settings SET value = ? WHERE `key` = ?', ['919999988888', 'whatsapp_number']);

    const devConfirm = runScript('database/setup.js', { NODE_ENV: 'development' }, 'YES\n');
    assert.strictEqual(devConfirm.status, 0, `db:setup with YES failed: ${devConfirm.stderr}`);

    const [afterItem] = await query('SELECT name FROM menu_items WHERE id = 1');
    const [afterWa] = await query('SELECT value FROM settings WHERE `key` = ?', ['whatsapp_number']);
    assert.strictEqual(afterItem.name, 'Custom Dish Override Name', 'seed.sql must NOT overwrite modified dish row');
    assert.strictEqual(afterWa.value, '919999988888', 'seed.sql must NOT overwrite modified whatsapp_number');
  } finally {
    await query('UPDATE menu_items SET name = ? WHERE id = 1', [origItem.name]);
    await query('UPDATE settings SET value = ? WHERE `key` = ?', [origWa.value, 'whatsapp_number']);
  }

  console.log('PASS [2] db:schema / db:seed-demo / db:setup production block, YES prompt & INSERT IGNORE preservation');
}

function testJsonLdEscaping() {
  const { buildLocalBusinessSchema } = require('../src/controllers/publicController');
  const payload = '</script><meta http-equiv="refresh" content="0;url=https://example.com">\u2028\u2029';
  const rawJson = buildLocalBusinessSchema(
    {
      site_title: 'VKS Catering',
      tagline: payload,
      phone: '+91 98422 55511',
      email: 'bookings@vkscatering.in',
      address: payload,
      hours: '7am-10pm'
    },
    {}
  );

  assert(!rawJson.includes('</script>'), 'JSON-LD must escape < to prevent </script> breakout');
  assert(!rawJson.includes('<meta'), 'JSON-LD must escape < before tags');
  assert(!rawJson.includes('\u2028') && !rawJson.includes('\u2029'), 'JSON-LD must escape U+2028/U+2029');

  const parsed = JSON.parse(rawJson);
  assert(parsed.description.includes(payload), 'Parsed JSON-LD must preserve decoded tagline text');
  assert.strictEqual(parsed.address.streetAddress, payload, 'Parsed JSON-LD must preserve decoded address');

  console.log('PASS [3] JSON-LD escaping prevents </script> injection while staying valid JSON-LD');
}

async function testProxyAndProductionFlags() {
  // 1) TRUST_PROXY=true rejected at startup
  const badProxy = runNodeEval("require('./src/config/env');", { TRUST_PROXY: 'true' });
  assert.notStrictEqual(badProxy.status, 0, 'TRUST_PROXY=true must fail startup');
  assert(badProxy.stderr.includes('TRUST_PROXY'), 'Startup error must clearly mention TRUST_PROXY');

  // 2) Production without BASE_URL or SITE_URL fails validateConfig()
  const missingBase = runNodeEval(
    "const { validateConfig } = require('./src/config/env'); validateConfig();",
    {
      NODE_ENV: 'production',
      BASE_URL: '',
      SITE_URL: '',
      TRUST_PROXY: '1',
      DB_USER: 'vks_app',
      DB_PASSWORD: 'strong_password_123',
      SESSION_SECRET: 'a_very_long_secret_key_for_testing_123456'
    }
  );
  assert.notStrictEqual(missingBase.status, 0, 'Production without BASE_URL or SITE_URL must fail');
  assert(missingBase.stderr.includes('BASE_URL'), 'Missing base URL error must name BASE_URL');

  // 3) Production SITE_URL fallback + allowPublicKeyRetrieval forced false
  const prodFlags = runNodeEval(
    "const { config, validateConfig } = require('./src/config/env'); validateConfig(); console.log(JSON.stringify({ baseUrl: config.baseUrl, pk: config.db.allowPublicKeyRetrieval, tp: config.trustProxy }));",
    {
      NODE_ENV: 'production',
      BASE_URL: '',
      SITE_URL: 'https://vks-prod.example/',
      TRUST_PROXY: '1',
      DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true',
      DB_USER: 'vks_app',
      DB_PASSWORD: 'strong_password_123',
      SESSION_SECRET: 'a_very_long_secret_key_for_testing_123456'
    }
  );
  assert.strictEqual(prodFlags.status, 0, `Prod flags check failed: ${prodFlags.stderr}`);
  const parsedFlags = JSON.parse(prodFlags.stdout.trim());
  assert.strictEqual(parsedFlags.baseUrl, 'https://vks-prod.example');
  assert.strictEqual(parsedFlags.pk, false, 'allowPublicKeyRetrieval must be false in production');
  assert.strictEqual(parsedFlags.tp, 1, 'TRUST_PROXY=1 must parse to integer 1');

  // 4) express-rate-limit v8 with TRUST_PROXY=1 and X-Forwarded-For counts per client IP without ERR_ERL
  const { parseTrustProxy } = require('../src/config/env');
  const { enquiryLimiter, adminLoginLimiter } = require('../src/middleware/rateLimiter');
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(ROOT, 'src', 'views'));
  app.set('trust proxy', parseTrustProxy('1'));
  app.use(express.urlencoded({ extended: true }));
  app.post('/api/enquiries', enquiryLimiter, (_req, res) => res.json({ ok: true }));
  app.post('/admin/login', adminLoginLimiter, (_req, res) => res.status(401).send('Invalid'));

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  try {
    // /api/enquiries: 15 requests from 203.0.113.10 -> 16th hits 429; 203.0.113.11 still gets 200
    for (let i = 0; i < 15; i += 1) {
      const r = await httpRequest(port, {
        method: 'POST',
        path: '/api/enquiries',
        headers: { 'X-Forwarded-For': '203.0.113.10', Accept: 'application/json' }
      });
      assert.strictEqual(r.status, 200, `Request ${i + 1} for IP A should pass`);
    }
    const blockedA = await httpRequest(port, {
      method: 'POST',
      path: '/api/enquiries',
      headers: { 'X-Forwarded-For': '203.0.113.10', Accept: 'application/json' }
    });
    assert.strictEqual(blockedA.status, 429, '16th request for IP A must return 429');
    assert(blockedA.headers['retry-after'], '429 response must include Retry-After header');
    assert.strictEqual(JSON.parse(blockedA.body).ok, false);

    const allowedB = await httpRequest(port, {
      method: 'POST',
      path: '/api/enquiries',
      headers: { 'X-Forwarded-For': '203.0.113.11', Accept: 'application/json' }
    });
    assert.strictEqual(allowedB.status, 200, 'Different X-Forwarded-For IP B must not share IP A bucket');

    // /admin/login: 5 failed attempts from 203.0.113.20 -> 6th hits 429; 203.0.113.21 still gets 401
    for (let i = 0; i < 5; i += 1) {
      const r = await httpRequest(port, {
        method: 'POST',
        path: '/admin/login',
        headers: { 'X-Forwarded-For': '203.0.113.20', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'email=test@example.com&password=wrong'
      });
      assert.strictEqual(r.status, 401, `Admin login attempt ${i + 1} for IP C should be 401`);
    }
    const blockedLogin = await httpRequest(port, {
      method: 'POST',
      path: '/admin/login',
      headers: { 'X-Forwarded-For': '203.0.113.20', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=test@example.com&password=wrong'
    });
    assert.strictEqual(blockedLogin.status, 429, '6th failed /admin/login for IP C must return 429');
    assert(blockedLogin.headers['retry-after'], '/admin/login 429 must include Retry-After header');
    assert(blockedLogin.body.includes('Too many failed login attempts'), '/admin/login 429 must render friendly error');

    const allowedLoginD = await httpRequest(port, {
      method: 'POST',
      path: '/admin/login',
      headers: { 'X-Forwarded-For': '203.0.113.21', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=test@example.com&password=wrong'
    });
    assert.strictEqual(allowedLoginD.status, 401, 'Different X-Forwarded-For IP D must not share /admin/login bucket');
  } finally {
    await new Promise((r) => server.close(r));
  }

  console.log('PASS [4] TRUST_PROXY, prod BASE_URL/SITE_URL, allowPublicKeyRetrieval=false & per-IP X-Forwarded-For limits');
}

function testWhatsAppBuilder() {
  const { buildWhatsAppUrl } = require('../src/utils/whatsapp');

  const manyItems = Array.from({ length: 80 }, (_, idx) => `- Dish Item #${idx + 1} x 50`);
  const cases = [
    { label: '1000 emoji', notes: '🍛'.repeat(1000), itemLines: manyItems.slice(0, 5) },
    { label: '1000 Tamil chars', notes: 'தமிழ்நன்றி'.repeat(100), itemLines: manyItems.slice(0, 5) },
    {
      label: '5000 mix + special chars + newlines',
      notes: ('Coimbatore தமிழ் 🎉 <>&"\'\n').repeat(250),
      itemLines: manyItems
    },
    { label: '80 items only', notes: 'Please keep vegan counter separate.', itemLines: manyItems },
    { label: 'lone surrogate safety', notes: 'Test \uD800 broken \uDC00 surrogate', itemLines: manyItems.slice(0, 2) }
  ];

  for (const c of cases) {
    const url = buildWhatsAppUrl('919842255511', {
      itemLines: c.itemLines,
      packageLine: 'Package: Kongu Heritage Veg Feast',
      eventTypeLine: 'Event Type: Wedding',
      eventSummaryLine: 'Event: Wedding on 2027-01-15 for 500 guests at Codissia Hall, Coimbatore',
      notes: c.notes
    });

    assert(url.startsWith('https://wa.me/919842255511?text='), `${c.label}: invalid wa.me prefix`);
    assert(url.length <= 1800, `${c.label}: URL length ${url.length} exceeds 1800`);
    const decoded = decodeURIComponent(url.split('?text=')[1]);
    assert(!decoded.includes('₹') && !decoded.includes('Estimated Total'), `${c.label}: must not include price or total`);
    assert(decoded.includes('Package: Kongu Heritage Veg Feast'), `${c.label}: must preserve package line`);
    assert(decoded.includes('Event Type: Wedding'), `${c.label}: must preserve event type line`);
    assert(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(decoded), `${c.label}: unpaired surrogate found`);
  }

  console.log('PASS [5] WhatsApp URL builder handles 1000 emoji, Tamil, 5000 mix, 80 items, lone surrogates <= 1800 chars');
}

async function testEndToEndJsonLdAndUnicodeEnquiry() {
  const app = require('../server');
  const { query, pool } = require('../src/config/db');
  const { getTodayIstDateString } = require('../src/controllers/enquiryController');

  const appServer = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = appServer.address().port;

  const [origTagline] = await query('SELECT value FROM settings WHERE `key` = ?', ['tagline']);
  const [origAddress] = await query('SELECT value FROM settings WHERE `key` = ?', ['address']);
  const xssPayload = '</script><meta http-equiv="refresh" content="0;url=https://example.com">';
  let createdEnquiryId = null;

  try {
    // 1) Live GET / JSON-LD breakout check with malicious tagline & address
    await query('UPDATE settings SET value = ? WHERE `key` = ?', [xssPayload, 'tagline']);
    await query('UPDATE settings SET value = ? WHERE `key` = ?', [xssPayload, 'address']);

    const homeRes = await httpRequest(port, { path: '/' });
    assert.strictEqual(homeRes.status, 200);
    assert(!homeRes.body.includes('<meta http-equiv="refresh"'), 'Rendered HTML must not contain injected meta refresh tag');
    const ldMatch = homeRes.body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert(ldMatch, 'Home page must contain JSON-LD script block');
    const parsedLd = JSON.parse(ldMatch[1]);
    assert.strictEqual(parsedLd.address.streetAddress, xssPayload, 'Live JSON-LD must parse cleanly back to original string');

    // 2) Live POST /api/enquiries with emoji + Tamil + special chars (<>&"'\n)
    const menuRes = await httpRequest(port, { path: '/menu' });
    const cookieHeader = (menuRes.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
    const csrfMatch = menuRes.body.match(/<meta name="csrf-token" content="([^"]+)"/);
    const csrfToken = csrfMatch ? csrfMatch[1] : '';

    const specialNotes = `${'🍛'.repeat(120)} தமிழ்நன்றி <>&"'\nLine2`;
    const postRes = await httpRequest(port, {
      method: 'POST',
      path: '/api/enquiries',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: cookieHeader,
        'x-csrf-token': csrfToken,
        'X-Forwarded-For': '198.51.100.99'
      },
      body: JSON.stringify({
        name: 'Regression Test தமிழ்',
        phone: '9876500001',
        event_type: 'Wedding',
        event_date: getTodayIstDateString(),
        location: 'RS Puram, Coimbatore',
        guests: 100,
        notes: specialNotes,
        items: [{ menu_item_id: 1, quantity: 100 }, { menu_item_id: 6, quantity: 100 }]
      })
    });

    assert.strictEqual(postRes.status, 201, `Expected 201 from POST /api/enquiries, got ${postRes.status}: ${postRes.body}`);
    const data = JSON.parse(postRes.body);
    assert.strictEqual(data.ok, true);
    assert(data.enquiryId > 0);
    assert(data.whatsappUrl.startsWith('https://wa.me/'));
    assert(data.whatsappUrl.length <= 1800, `Returned wa.me URL exceeded 1800: ${data.whatsappUrl.length}`);
    decodeURIComponent(data.whatsappUrl.split('?text=')[1]);
    createdEnquiryId = data.enquiryId;

    console.log('PASS [7] End-to-end live GET / JSON-LD + POST /api/enquiries Unicode/emoji DB save & wa.me URL');
  } finally {
    await query('UPDATE settings SET value = ? WHERE `key` = ?', [origTagline.value, 'tagline']);
    await query('UPDATE settings SET value = ? WHERE `key` = ?', [origAddress.value, 'address']);
    if (createdEnquiryId) {
      await query('DELETE FROM enquiry_items WHERE enquiry_id = ?', [createdEnquiryId]);
      await query('DELETE FROM enquiries WHERE id = ?', [createdEnquiryId]);
      await query('DELETE FROM customers WHERE phone = ?', ['9876500001']);
    }
    await new Promise((r) => appServer.close(r));
  }
}

async function testReviewRateLimiter() {
  const { reviewLimiter } = require('../src/middleware/rateLimiter');
  const app = express();
  app.set('trust proxy', 1);
  app.post('/api/reviews', reviewLimiter, (_req, res) => res.status(201).json({ ok: true }));

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  try {
    for (let i = 0; i < 5; i += 1) {
      const okRes = await httpRequest(port, {
        method: 'POST',
        path: '/api/reviews',
        headers: { 'X-Forwarded-For': '198.51.100.77', Accept: 'application/json' }
      });
      assert.strictEqual(okRes.status, 201);
    }

    const res6 = await httpRequest(port, {
      method: 'POST',
      path: '/api/reviews',
      headers: { 'X-Forwarded-For': '198.51.100.77', Accept: 'application/json' }
    });
    assert.strictEqual(res6.status, 429, '6th review within hour must return 429');
    assert(res6.headers['retry-after'], 'Review 429 must include Retry-After header');
    const json = JSON.parse(res6.body);
    assert.strictEqual(json.ok, false);
    assert(typeof json.message === 'string' && json.message.length > 0);
  } finally {
    await new Promise((r) => server.close(r));
  }

  // Dummy limiter check placeholder for standalone rateLimit usage sanity
  assert(typeof rateLimit === 'function');
  console.log('PASS [6] Review limiter returns JSON { ok:false, message }, 429 & Retry-After on 6th request');
}

(async () => {
  const { pool } = require('../src/config/db');
  try {
    await testDbOutageErrorHandling();
    await testDbSetupSafety();
    testJsonLdEscaping();
    await testProxyAndProductionFlags();
    testWhatsAppBuilder();
    await testReviewRateLimiter();
    await testEndToEndJsonLdAndUnicodeEnquiry();
    const { runRound2Tests } = require('./round2Tests');
    await runRound2Tests();
    const { runReAuditFixTests } = require('./reAuditFixesTests');
    await runReAuditFixTests();
    const { runPhaseATests } = require('./phaseATests');
    await runPhaseATests();
    const { runPhaseBTests } = require('./phaseBTests');
    await runPhaseBTests();
    const { runPhaseCTests } = require('./phaseCTests');
    await runPhaseCTests();
    const { runRebrandTests } = require('./rebrandTests');
    await runRebrandTests();
    const { runNoPricingTests } = require('./noPricingTests');
    await runNoPricingTests();
    const { runI18nTests } = require('./i18nTests');
    await runI18nTests();
    const biRes = runScript('tests/bilingualDbTests.js');
    if (biRes.stdout) process.stdout.write(biRes.stdout);
    if (biRes.stderr) process.stderr.write(biRes.stderr);
    assert.strictEqual(biRes.status, 0, 'bilingualDbTests must pass in fresh process');
    const { runDeployDemoTests } = require('./deployDemoTests');
    await runDeployDemoTests();
    console.log('\nALL ROUND 1, ROUND 2, RE-AUDIT, PHASE A, PHASE B, PHASE C, REBRAND, NO-PRICING, I18N, BILINGUAL-DB & DEMO-DEPLOY REGRESSION TESTS PASSED.');
    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error('\nREGRESSION TEST FAILED:', err);
    try { await pool.end(); } catch (_) {}
    process.exit(1);
  }
})();
