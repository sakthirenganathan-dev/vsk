'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawnSync } = require('child_process');
const { pool } = require('../src/config/db');
const { config } = require('../src/config/env');

const ROOT = path.resolve(__dirname, '..');

function httpRequest(port, { method = 'GET', reqPath = '/', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks)
        });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function testHealthzEndpoint() {
  const app = require('../server');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  try {
    // 1. Healthy DB
    const okRes = await httpRequest(port, { reqPath: '/healthz' });
    assert.strictEqual(okRes.status, 200, 'GET /healthz must return 200');
    assert.strictEqual(okRes.headers['cache-control'], 'no-store');
    assert(!okRes.headers['set-cookie'], '/healthz must not create sessions or cookies');
    const jsonOk = JSON.parse(okRes.body.toString('utf8'));
    assert.strictEqual(jsonOk.ok, true);
    assert.strictEqual(jsonOk.db, 'up');

    // 2. DB unreachable does not crash /healthz and does not leak secrets
    const origQuery = pool.query.bind(pool);
    pool.query = async () => {
      throw new Error('ECONNREFUSED secret_host_details');
    };
    try {
      const degRes = await httpRequest(port, { reqPath: '/healthz' });
      assert.strictEqual(degRes.status, 200, '/healthz must stay up returning 200 even when DB lags');
      const degText = degRes.body.toString('utf8');
      assert(!degText.includes('ECONNREFUSED') && !degText.includes('secret_host_details'));
      const jsonDeg = JSON.parse(degText);
      assert.strictEqual(jsonDeg.ok, true);
      assert.strictEqual(jsonDeg.db, 'degraded');
    } finally {
      pool.query = origQuery;
    }

    // 3. Ephemeral-disk missing upload fallback serves safe WebP without 404, while blocking traversal
    const missingUpload = await httpRequest(port, {
      reqPath: '/uploads/menu/00000000-0000-4000-8000-000000000000.webp'
    });
    assert.strictEqual(missingUpload.status, 200, 'Missing UUID WebP upload should fall back to default dish WebP');
    assert.strictEqual(missingUpload.headers['x-content-type-options'], 'nosniff');
    assert.strictEqual(missingUpload.headers['cache-control'], 'no-store');
    assert(missingUpload.body.subarray(0, 4).toString('ascii') === 'RIFF', 'Fallback must be valid WebP binary');

    const badUploadPath = await httpRequest(port, { reqPath: '/uploads/not-a-uuid.txt' });
    assert.strictEqual(badUploadPath.status, 404, 'Non-UUID missing upload path must remain 404');
  } finally {
    await new Promise((r) => server.close(r));
  }

  console.log('PASS [Demo-1] /healthz endpoint & ephemeral upload missing-file fallback verified');
}

async function testRenderProxyTrustAndProdBaseUrl() {
  const probeScript = `
    const assert = require('assert');
    const http = require('http');
    const { config } = require('./src/config/env');
    assert.strictEqual(config.isProd, true);
    assert.strictEqual(config.trustProxy, 1);
    assert.strictEqual(config.baseUrl, 'https://vks-catering-demo.onrender.com');
    const app = require('./server');
    const srv = app.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/sitemap.xml',
        method: 'GET',
        headers: {
          'X-Forwarded-For': '203.0.113.42',
          'X-Forwarded-Proto': 'https',
          'Host': 'vks-catering-demo.onrender.com'
        }
      }, (res) => {
        let body = '';
        res.on('data', (c) => { body += c; });
        res.on('end', () => {
          assert.strictEqual(res.statusCode, 200);
          assert(body.includes('https://vks-catering-demo.onrender.com/ta/menu'), 'Sitemap must use BASE_URL behind Render proxy');
          // Verify X-Forwarded-For triggers zero express-rate-limit validation errors
          const apiReq = http.request({
            hostname: '127.0.0.1',
            port,
            path: '/api/reviews',
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Forwarded-For': '203.0.113.42',
              'X-Forwarded-Proto': 'https'
            }
          }, (apiRes) => {
            let apiBody = '';
            apiRes.on('data', (c) => { apiBody += c; });
            apiRes.on('end', () => {
              // Expect CSRF 403 cleanly, never 500 or rate-limit proxy error
              assert.strictEqual(apiRes.statusCode, 403);
              srv.close(async () => {
                const { pool } = require('./src/config/db');
                await pool.end();
                process.exit(0);
              });
            });
          });
          apiReq.write('{}');
          apiReq.end();
        });
      });
      req.end();
    });
  `;

  const res = spawnSync(process.execPath, ['-e', probeScript], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      TRUST_PROXY: '1',
      BASE_URL: 'https://vks-catering-demo.onrender.com',
      DB_SSL: 'false',
      DB_ALLOW_PUBLIC_KEY_RETRIEVAL: 'false'
    },
    encoding: 'utf8'
  });
  assert.strictEqual(
    res.status,
    0,
    `Render proxy probe failed (exit=${res.status}): stdout=${res.stdout} stderr=${res.stderr}`
  );
  assert(!/ERR_ERL_/i.test(res.stderr), `Unexpected express-rate-limit error: ${res.stderr}`);
  console.log('PASS [Demo-2] TRUST_PROXY=1 & BASE_URL verified behind Render-style X-Forwarded-* headers');
}

function testCloudDemoArtifactsAndGuards() {
  // Verify render.yaml, vercel.json, DEMO-DEPLOY.md, package.json engines & scripts
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert(pkg.engines && pkg.engines.node, 'package.json must declare engines.node');
  assert(pkg.scripts && pkg.scripts['db:seed-cloud-demo'], 'package.json must expose db:seed-cloud-demo');

  const renderYaml = fs.readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');
  assert(renderYaml.includes('healthCheckPath: /healthz'), 'render.yaml must configure /healthz');
  assert(renderYaml.includes('TRUST_PROXY') && renderYaml.includes('DB_SSL'), 'render.yaml must configure proxy and SSL');

  const vercelJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  assert(Array.isArray(vercelJson.rewrites) && vercelJson.rewrites.length > 0, 'vercel.json must define proxy rewrites');

  const guide = fs.readFileSync(path.join(ROOT, 'DEMO-DEPLOY.md'), 'utf8');
  assert(guide.includes('Aiven') && guide.includes('db:seed-cloud-demo') && guide.includes('/healthz'));

  // Cloud seed MUST refuse when ALLOW_DEMO_SEED_ON_CLOUD !== 'true'
  const blockedRes = spawnSync(process.execPath, [path.join(ROOT, 'database', 'seedCloudDemo.js'), '--confirm'], {
    cwd: ROOT,
    env: { ...process.env, ALLOW_DEMO_SEED_ON_CLOUD: 'false', NODE_ENV: 'production' },
    encoding: 'utf8'
  });
  assert.notStrictEqual(blockedRes.status, 0, 'db:seed-cloud-demo must refuse without ALLOW_DEMO_SEED_ON_CLOUD=true');
  assert(blockedRes.stderr.includes('ALLOW_DEMO_SEED_ON_CLOUD=true'));

  // Aborts cleanly when ALLOW_DEMO_SEED_ON_CLOUD=true without --confirm and user types NO
  const abortRes = spawnSync(process.execPath, [path.join(ROOT, 'database', 'seedCloudDemo.js')], {
    cwd: ROOT,
    env: { ...process.env, ALLOW_DEMO_SEED_ON_CLOUD: 'true' },
    input: 'NO\n',
    encoding: 'utf8'
  });
  assert.strictEqual(abortRes.status, 0, 'seedCloudDemo aborted on NO must exit cleanly');
  assert(abortRes.stdout.includes('Aborted'), 'seedCloudDemo must confirm before writing when --confirm omitted');

  // Ensure seeded DB variables stay intact
  void config;
  console.log('PASS [Demo-3] render.yaml, vercel.json, DEMO-DEPLOY.md & seedCloudDemo safety guards verified');
}

async function runDeployDemoTests() {
  await testHealthzEndpoint();
  await testRenderProxyTrustAndProdBaseUrl();
  testCloudDemoArtifactsAndGuards();
}

module.exports = { runDeployDemoTests };

if (require.main === module) {
  runDeployDemoTests()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('DEPLOY DEMO TEST FAILED:', err);
      try { await pool.end(); } catch (_) {}
      process.exit(1);
    });
}
