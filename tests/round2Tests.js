'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const bcrypt = require('bcrypt');
const sharp = require('sharp');
const adminModel = require('../src/models/adminModel');
const { config } = require('../src/config/env');
const { query } = require('../src/config/db');
const { getTodayIstDateString } = require('../src/controllers/enquiryController');
const { deleteUploadedFile } = require('../src/middleware/upload');

const ROOT = path.resolve(__dirname, '..');

function requestWithJar(port, { method = 'GET', path: reqPath = '/', headers = {}, body = null, jar = null }) {
  return new Promise((resolve, reject) => {
    const reqHeaders = { ...headers };
    if (jar && jar.size > 0) {
      reqHeaders.Cookie = Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
    }
    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method, headers: reqHeaders },
      (res) => {
        const setCookies = res.headers['set-cookie'] || [];
        if (jar) {
          for (const rawCookie of setCookies) {
            const pair = rawCookie.split(';')[0];
            const eq = pair.indexOf('=');
            if (eq > 0) {
              jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
            }
          }
        }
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
    if (body) req.write(body);
    req.end();
  });
}

function buildMultipartBody(boundary, fields, files = []) {
  const parts = [];
  for (const [name, value] of fields) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
        'utf8'
      )
    );
  }
  for (const f of files) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${f.fieldName}"; filename="${f.filename}"\r\nContent-Type: ${f.contentType}\r\n\r\n`,
        'utf8'
      )
    );
    parts.push(f.buffer);
    parts.push(Buffer.from('\r\n', 'utf8'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return Buffer.concat(parts);
}

async function loginAdminJar(port, email, password, xffIp = '198.51.100.1') {
  const jar = new Map();
  const loginPage = await requestWithJar(port, {
    path: '/admin/login',
    jar,
    headers: { 'X-Forwarded-For': xffIp }
  });
  const m = loginPage.body.match(/name="_csrf"\s+value="([^"]+)"/);
  assert(m, 'Missing CSRF token on /admin/login');
  const csrf = m[1];

  const formBody = new URLSearchParams({
    _csrf: csrf,
    next: '/admin',
    email,
    password
  }).toString();

  const postRes = await requestWithJar(port, {
    method: 'POST',
    path: '/admin/login',
    jar,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'X-Forwarded-For': xffIp
    },
    body: formBody
  });
  assert.strictEqual(postRes.status, 302, `Admin login failed for ${email}: status ${postRes.status}`);
  return jar;
}

function extractCsrfFromHtml(html) {
  const m = html.match(/name="_csrf"\s+value="([^"]+)"/);
  return m ? m[1] : '';
}

async function runRound2Tests() {
  const app = require('../server');
  const appServer = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = appServer.address().port;

  const adminEmail = config.adminSeed.email;
  const adminPassword = config.adminSeed.password;
  const TINY_WEBP = await sharp({
    create: { width: 16, height: 16, channels: 3, background: { r: 139, g: 0, b: 0 } }
  }).webp().toBuffer();

  try {
    // 1. MULTIPART FORMS HAVE _csrf FIRST + UPLOAD AUTH & SIZE ORDERING
    for (const viewFile of ['menu-form.ejs', 'package-form.ejs', 'gallery.ejs']) {
      const src = fs.readFileSync(path.join(ROOT, 'src', 'views', 'admin', viewFile), 'utf8');
      const csrfIdx = src.indexOf('name="_csrf"');
      const fileIdx = src.indexOf('type="file"');
      assert(csrfIdx !== -1 && fileIdx !== -1 && csrfIdx < fileIdx, `${viewFile}: _csrf must appear before file input`);
    }

    // 1a) Unauthenticated 20 MB POST rejected immediately with 302 redirect (before multer)
    const unauthBoundary = '----VksUnauthBoundary123';
    const big20Mb = Buffer.alloc(20 * 1024 * 1024, 0x41);
    const unauthPayload = buildMultipartBody(
      unauthBoundary,
      [['category', 'Events']],
      [{ fieldName: 'images', filename: 'huge.webp', contentType: 'image/webp', buffer: big20Mb }]
    );
    const unauthRes = await requestWithJar(port, {
      method: 'POST',
      path: '/admin/gallery/upload',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${unauthBoundary}`,
        'Content-Length': unauthPayload.length
      },
      body: unauthPayload
    });
    assert.strictEqual(unauthRes.status, 302, 'Unauthenticated 20 MB upload must redirect immediately');
    assert(unauthRes.headers.location.includes('/admin/login'));

    // Log in Admin Session A
    const jarA = await loginAdminJar(port, adminEmail, adminPassword, '198.51.100.10');

    // 1b) Authenticated missing/wrong CSRF with file BEFORE _csrf rejects immediately with 403
    const badCsrfBoundary = '----VksBadCsrfBoundary';
    const badCsrfBody = buildMultipartBody(
      badCsrfBoundary,
      [],
      [{ fieldName: 'image', filename: 'test.webp', contentType: 'image/webp', buffer: TINY_WEBP }]
    );
    const badCsrfRes = await requestWithJar(port, {
      method: 'POST',
      path: '/admin/menu',
      jar: jarA,
      headers: {
        'Content-Type': `multipart/form-data; boundary=${badCsrfBoundary}`,
        'Content-Length': badCsrfBody.length
      },
      body: badCsrfBody
    });
    assert.strictEqual(badCsrfRes.status, 403, 'Missing/invalid CSRF upload must return 403 immediately');

    // 1c) Authenticated 3 MB image with valid _csrf FIRST shows friendly max 2 MB error (not Session expired)
    const addMenuPage = await requestWithJar(port, { path: '/admin/menu/new', jar: jarA });
    const menuCsrf = extractCsrfFromHtml(addMenuPage.body);
    const oversizedBoundary = '----VksOversizedBoundary';
    const oversizedBuf = Buffer.concat([TINY_WEBP, Buffer.alloc(3 * 1024 * 1024, 0x00)]);
    const oversizedBody = buildMultipartBody(
      oversizedBoundary,
      [
        ['_csrf', menuCsrf],
        ['name', 'Oversized Test Dish'],
        ['category_id', '1'],
        ['description', 'Testing 3 MB file size rejection'],
        ['price', '100'],
        ['is_veg', '1'],
        ['meal_type', 'lunch'],
        ['status', 'active']
      ],
      [{ fieldName: 'image', filename: 'big.webp', contentType: 'image/webp', buffer: oversizedBuf }]
    );
    const oversizedRes = await requestWithJar(port, {
      method: 'POST',
      path: '/admin/menu',
      jar: jarA,
      headers: {
        'Content-Type': `multipart/form-data; boundary=${oversizedBoundary}`,
        'Content-Length': oversizedBody.length
      },
      body: oversizedBody
    });
    assert.strictEqual(oversizedRes.status, 400, `Expected 400 size error, got ${oversizedRes.status}`);
    assert(oversizedRes.body.includes('max 2 MB'), 'Oversized upload must display friendly max 2 MB error');
    assert(!oversizedRes.body.includes('Session Expired'), 'Oversized upload must NOT show Session Expired');

    // 1d) Valid upload succeeds and cleanup deletes uploaded file + DB record
    const validBoundary = '----VksValidUploadBoundary';
    const validUploadBody = buildMultipartBody(
      validBoundary,
      [
        ['_csrf', menuCsrf],
        ['name', 'R2 Valid Upload Dish'],
        ['category_id', '1'],
        ['description', 'Valid WebP upload regression check'],
        ['price', '145.50'],
        ['is_veg', '1'],
        ['meal_type', 'lunch'],
        ['status', 'active']
      ],
      [{ fieldName: 'image', filename: 'valid.webp', contentType: 'image/webp', buffer: TINY_WEBP }]
    );
    const validUploadRes = await requestWithJar(port, {
      method: 'POST',
      path: '/admin/menu',
      jar: jarA,
      headers: {
        'Content-Type': `multipart/form-data; boundary=${validBoundary}`,
        'Content-Length': validUploadBody.length
      },
      body: validUploadBody
    });
    assert.strictEqual(validUploadRes.status, 302, 'Valid upload must succeed with redirect');
    const [uploadedDish] = await query('SELECT id, image FROM menu_items WHERE name = ? LIMIT 1', ['R2 Valid Upload Dish']);
    assert(uploadedDish && uploadedDish.image && uploadedDish.image.startsWith('/uploads/menu/'), 'Uploaded dish WebP must be saved');
    deleteUploadedFile(uploadedDish.image);
    await query('DELETE FROM menu_items WHERE id = ?', [uploadedDish.id]);

    console.log('PASS [R2-1] Upload routes: unauth 20MB blocked, early CSRF reject, 3MB friendly size error, valid WebP works');

    // 2. PASSWORD CHANGE: REGENERATE SESSION, LOG OUT SECOND BROWSER, RATE LIMIT
    const jarB = await loginAdminJar(port, adminEmail, adminPassword, '198.51.100.11');
    const preCheckB = await requestWithJar(port, { path: '/admin', jar: jarB });
    assert.strictEqual(preCheckB.status, 200, 'Browser B should initially be authenticated');

    const oldSidA = jarA.get('vks.sid');
    const cpPageA = await requestWithJar(port, { path: '/admin/change-password', jar: jarA });
    const cpCsrfA = extractCsrfFromHtml(cpPageA.body);
    const tempPassword = `${adminPassword}_Tmp!2026`;

    const cpRes = await requestWithJar(port, {
      method: 'POST',
      path: '/admin/change-password',
      jar: jarA,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': '198.51.100.12' },
      body: new URLSearchParams({
        _csrf: cpCsrfA,
        current_password: adminPassword,
        new_password: tempPassword,
        confirm_password: tempPassword
      }).toString()
    });
    assert.strictEqual(cpRes.status, 200, 'Password change should succeed cleanly');
    assert.notStrictEqual(jarA.get('vks.sid'), oldSidA, 'Password change must regenerate current session ID');

    // Browser B must now be logged out!
    const afterCheckB = await requestWithJar(port, { path: '/admin', jar: jarB });
    assert.strictEqual(afterCheckB.status, 302, 'Browser B must be logged out after Browser A changes password');
    assert(afterCheckB.headers.location.includes('/admin/login'));

    // Rate limit test on POST /admin/change-password (5 wrong current_password attempts -> 6th returns 429)
    const cpPageA2 = await requestWithJar(port, { path: '/admin/change-password', jar: jarA });
    let cpCsrfLoop = extractCsrfFromHtml(cpPageA2.body);
    for (let i = 0; i < 5; i += 1) {
      const failCp = await requestWithJar(port, {
        method: 'POST',
        path: '/admin/change-password',
        jar: jarA,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': '198.51.100.13' },
        body: new URLSearchParams({
          _csrf: cpCsrfLoop,
          current_password: 'WrongPassword123!',
          new_password: adminPassword,
          confirm_password: adminPassword
        }).toString()
      });
      assert.strictEqual(failCp.status, 400, `Attempt ${i + 1} should return 400`);
    }
    const blockedCp = await requestWithJar(port, {
      method: 'POST',
      path: '/admin/change-password',
      jar: jarA,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': '198.51.100.13' },
      body: new URLSearchParams({
        _csrf: cpCsrfLoop,
        current_password: 'WrongPassword123!',
        new_password: adminPassword,
        confirm_password: adminPassword
      }).toString()
    });
    assert.strictEqual(blockedCp.status, 429, '6th wrong change-password attempt must hit 429 rate limit');

    // Also restore exact original admin password hash so .env stays in sync
    const seededAdmin = await adminModel.findByEmail(adminEmail);
    const origHash = await bcrypt.hash(adminPassword, 12);
    await adminModel.updatePasswordHash(seededAdmin.id, origHash);
    console.log('PASS [R2-2] Password change regenerates session, logs out other browser, and rate-limits failures');

    // 3. CUSTOMERS UNIQUE PHONE + 10 CONCURRENT REQUESTS
    const pubJar = new Map();
    const menuPage = await requestWithJar(port, { path: '/menu', jar: pubJar });
    const pubCsrf = (menuPage.body.match(/<meta name="csrf-token" content="([^"]+)"/) || [])[1];
    const concurrentPhone = '9876599900';

    // 10 requests with distinct guest counts / items so double-submit doesn't collapse them, testing atomic customer upsert
    const concurrentPromises = Array.from({ length: 10 }, (_, idx) =>
      requestWithJar(port, {
        method: 'POST',
        path: '/api/enquiries',
        jar: pubJar,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-csrf-token': pubCsrf,
          'X-Forwarded-For': `198.51.101.${idx + 1}`
        },
        body: JSON.stringify({
          name: `Concurrent User ${idx}`,
          phone: concurrentPhone,
          event_type: 'Wedding',
          event_date: getTodayIstDateString(),
          location: 'RS Puram, Coimbatore',
          guests: 100 + idx,
          notes: `Concurrent #${idx}`,
          items: [{ menu_item_id: 1, quantity: 10 + idx }]
        })
      })
    );
    const concurrentResults = await Promise.all(concurrentPromises);
    for (const r of concurrentResults) {
      assert.strictEqual(r.status, 201, `Concurrent enquiry failed: ${r.status} ${r.body}`);
    }
    const custRows = await query('SELECT id FROM customers WHERE phone = ?', [concurrentPhone]);
    assert.strictEqual(custRows.length, 1, '10 concurrent requests with new phone must create exactly 1 customer row');

    // Clean up concurrent enquiries + customer
    const custId = custRows[0].id;
    const concEnqs = await query('SELECT id FROM enquiries WHERE customer_id = ?', [custId]);
    if (concEnqs.length > 0) {
      const eIds = concEnqs.map((r) => r.id);
      const ph = eIds.map(() => '?').join(', ');
      await query(`DELETE FROM enquiry_items WHERE enquiry_id IN (${ph})`, eIds);
      await query(`DELETE FROM enquiries WHERE id IN (${ph})`, eIds);
    }
    await query('DELETE FROM customers WHERE id = ?', [custId]);
    console.log('PASS [R2-3] Customers UNIQUE phone handles 10 concurrent requests with exactly 1 customer row');

    // 4. DOUBLE SUBMIT GUARD (WITHIN 60s RETURNS EXISTING ENQUIRY + WHATSAPP URL)
    const doublePhone = '9876599901';
    const dupPayload = JSON.stringify({
      name: 'Double Submit Tester',
      phone: doublePhone,
      event_type: 'Birthday / Party',
      event_date: getTodayIstDateString(),
      location: 'Peelamedu, Coimbatore',
      guests: 75,
      notes: 'Same payload test',
      items: [{ menu_item_id: 1, quantity: 50 }, { menu_item_id: 6, quantity: 50 }]
    });

    const firstSub = await requestWithJar(port, {
      method: 'POST',
      path: '/api/enquiries',
      jar: pubJar,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-csrf-token': pubCsrf,
        'X-Forwarded-For': '198.51.102.1'
      },
      body: dupPayload
    });
    const secondSub = await requestWithJar(port, {
      method: 'POST',
      path: '/api/enquiries',
      jar: pubJar,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-csrf-token': pubCsrf,
        'X-Forwarded-For': '198.51.102.2'
      },
      body: dupPayload
    });
    assert.strictEqual(firstSub.status, 201);
    assert.strictEqual(secondSub.status, 200);
    const firstJson = JSON.parse(firstSub.body);
    const secondJson = JSON.parse(secondSub.body);
    assert.strictEqual(firstJson.deduplicated, false);
    assert.strictEqual(secondJson.deduplicated, true);
    assert.strictEqual(secondJson.enquiryId, firstJson.enquiryId, 'Duplicate submit must reuse existing enquiryId');
    assert.strictEqual(secondJson.whatsappUrl, firstJson.whatsappUrl, 'Duplicate submit must return identical WhatsApp URL');

    const dupEnqCount = await query(
      'SELECT COUNT(*) AS cnt FROM enquiries e INNER JOIN customers c ON c.id = e.customer_id WHERE c.phone = ?',
      [doublePhone]
    );
    assert.strictEqual(Number(dupEnqCount[0].cnt), 1, 'Database must hold only 1 enquiry after double submit');

    await query('DELETE FROM enquiry_items WHERE enquiry_id = ?', [firstJson.enquiryId]);
    await query('DELETE FROM enquiries WHERE id = ?', [firstJson.enquiryId]);
    await query('DELETE FROM customers WHERE phone = ?', [doublePhone]);
    console.log('PASS [R2-4] Double submit within 60s deduplicated and returns existing WhatsApp URL');

    // 5. MONEY: CANCELLED BOOKINGS EXCLUDED FROM SUMS, 0.004 REJECTED, affectedRows CHECKED, NO QUERY ERROR REFLECTION
    const bookingModel = require('../src/models/bookingModel');
    const [cust1] = await query('SELECT id FROM customers ORDER BY id ASC LIMIT 1');
    const cancelledRes = await query(
      "INSERT INTO bookings (customer_id, event_date, location, guests, total_amount, advance_amount, balance_amount, status) VALUES (?, '2026-12-30', 'Test Cancelled Venue', 50, 50000.00, 10000.00, 40000.00, 'cancelled')",
      [cust1.id]
    );
    const cancelledId = cancelledRes.insertId;

    const allSums = await bookingModel.listBookings({ status: 'all' });
    const cancelledSums = await bookingModel.listBookings({ status: 'cancelled' });
    assert(cancelledSums.sums.totalAmount >= 50000, 'status=cancelled filter should sum cancelled bookings');
    // Confirm allSums excluded cancelled booking by updating it temporarily vs checking difference
    await query('DELETE FROM bookings WHERE id = ?', [cancelledId]);
    const afterDeleteSums = await bookingModel.listBookings({ status: 'all' });
    assert.strictEqual(allSums.sums.totalAmount, afterDeleteSums.sums.totalAmount, 'status=all must exclude cancelled bookings from revenue sums');

    // Reject 0.004 and missing booking update redirects via session flash (not ?error= query)
    const bookingsPage = await requestWithJar(port, { path: '/admin/bookings', jar: jarA });
    const bookCsrf = extractCsrfFromHtml(bookingsPage.body);
    const badAmountPost = await requestWithJar(port, {
      method: 'POST',
      path: '/admin/bookings/1',
      jar: jarA,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        _csrf: bookCsrf,
        event_date: '2026-12-27',
        location: 'Codissia Hall',
        guests: '100',
        total_amount: '0.004',
        advance_amount: '0',
        status: 'confirmed'
      }).toString()
    });
    assert.strictEqual(badAmountPost.status, 302);
    assert(!badAmountPost.headers.location.includes('error='), 'Must use session flash, not ?error= query parameter');
    const bookFlashFollow = await requestWithJar(port, { path: badAmountPost.headers.location, jar: jarA });
    assert(bookFlashFollow.body.includes('2 decimal places') || bookFlashFollow.body.includes('0.01'), 'Must display flash validation error for 0.004');

    const missingEnqPost = await requestWithJar(port, {
      method: 'POST',
      path: '/admin/enquiries/999999/status',
      jar: jarA,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ _csrf: bookCsrf, status: 'contacted', notes: 'Missing test' }).toString()
    });
    assert.strictEqual(missingEnqPost.status, 302);
    const missingEnqFollow = await requestWithJar(port, { path: missingEnqPost.headers.location, jar: jarA });
    assert(missingEnqFollow.body.includes('no longer exists'), 'Missing enquiry update must show flash error via affectedRows check');

    // Check URL-reflected ?error= does NOT render an alert on detail views
    const enqReflected = await requestWithJar(port, { path: '/admin/enquiries/1?error=SPOOFED_TEXT', jar: jarA });
    assert(!enqReflected.body.includes('SPOOFED_TEXT'), 'Detail page must ignore ?error= query parameter');
    console.log('PASS [R2-5 & R2-7] Money sums exclude cancelled, 0.004 rejected, affectedRows checked, flash used without ?error=');

    // 6. PACKAGES FK + BACKFILL + RENAME-SAFE DELETE PROTECTION
    const pkgModel = require('../src/models/packageModel');
    const tempPkgId = await pkgModel.createPackage({
      name: 'Temp 50% Audit Package',
      description: 'Package for FK and rename-safe delete check.',
      pricePerHead: 300,
      minGuests: 50,
      inclusions: 'Rice\nPayasam',
      image: '/images/pkg-wedding.webp',
      status: 'active'
    });
    const pkgPhone = '9876599902';
    const pkgQuoteRes = await requestWithJar(port, {
      method: 'POST',
      path: '/api/quotes',
      jar: pubJar,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-csrf-token': pubCsrf,
        'X-Forwarded-For': '198.51.102.50'
      },
      body: JSON.stringify({
        name: 'Package FK Tester',
        phone: pkgPhone,
        event_type: 'Wedding',
        event_date: getTodayIstDateString(),
        location: 'RS Puram',
        guests: 60,
        package_id: tempPkgId,
        source: 'package',
        notes: 'Keep banana leaf'
      })
    });
    assert.strictEqual(pkgQuoteRes.status, 201);
    const pkgQuoteData = JSON.parse(pkgQuoteRes.body);
    const [enqRow] = await query('SELECT package_id, message FROM enquiries WHERE id = ?', [pkgQuoteData.enquiryId]);
    assert.strictEqual(Number(enqRow.package_id), tempPkgId, 'enquiries.package_id must be set');
    assert(enqRow.message.includes('[Package: Temp 50% Audit Package]'), 'Message must still contain package name');

    // Rename package and confirm ref_count stays 1 and delete is blocked!
    await pkgModel.updatePackage(tempPkgId, {
      name: 'Renamed FK Package',
      description: 'Package for FK and rename-safe delete check.',
      pricePerHead: 310,
      minGuests: 50,
      inclusions: 'Rice\nPayasam',
      image: '/images/pkg-wedding.webp',
      status: 'active'
    });
    const delBlocked = await pkgModel.deleteUnreferencedPackage(tempPkgId);
    assert.strictEqual(delBlocked.deleted, false, 'Referenced package must NOT be deleted even after rename');
    assert.strictEqual(delBlocked.refCount, 1);

    await query('DELETE FROM enquiries WHERE id = ?', [pkgQuoteData.enquiryId]);
    await query('DELETE FROM customers WHERE phone = ?', [pkgPhone]);
    const delAllowed = await pkgModel.deleteUnreferencedPackage(tempPkgId);
    assert.strictEqual(delAllowed.deleted, true, 'Unreferenced package can be deleted after cleanup');
    console.log('PASS [R2-6] Package FK saved, message preserved, rename-safe delete protection enforced');

    // 8. ACCESSIBILITY: SKIP LINKS & :focus-visible RULES
    for (const p of ['/', '/menu', '/admin/login']) {
      const r = await requestWithJar(port, { path: p });
      assert(r.body.includes('href="#mainContent"') && r.body.includes('vks-skip-link'), `${p}: missing Skip to main content link`);
      assert(r.body.includes('<main id="mainContent"'), `${p}: missing <main id="mainContent"> target`);
    }
    const adminDash = await requestWithJar(port, { path: '/admin', jar: jarA });
    assert(adminDash.body.includes('href="#mainContent"') && adminDash.body.includes('<main id="mainContent"'), '/admin: missing skip link or mainContent');

    const styleCss = fs.readFileSync(path.join(ROOT, 'public', 'css', 'style.css'), 'utf8');
    assert(styleCss.includes('.vks-skip-link') && styleCss.includes('outline: 3px solid'), 'style.css must include skip link and 3px focus-visible outlines');
    assert(styleCss.includes('#galleryLightboxModal button:focus-visible'), 'style.css must style lightbox :focus-visible controls');
    console.log('PASS [R2-8] Skip-to-main-content links & 3px :focus-visible rules verified on public & admin');
  } finally {
    await new Promise((r) => appServer.close(r));
  }
}

module.exports = { runRound2Tests };
