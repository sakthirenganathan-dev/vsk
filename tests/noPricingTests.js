'use strict';

const assert = require('assert');
const http = require('http');
const { query } = require('../src/config/db');
const { buildWhatsAppUrl } = require('../src/utils/whatsapp');
const { getTodayIstDateString } = require('../src/controllers/enquiryController');
const { runNullablePricingMigration } = require('../database/migrations/003_nullable_pricing_columns');

function httpRequest(port, { method = 'GET', path = '/', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, method, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function extractCsrf(html) {
  const m = String(html || '').match(/<meta name="csrf-token" content="([^"]+)"/) ||
            String(html || '').match(/name="_csrf"\s+value="([^"]+)"/);
  return m ? m[1] : '';
}

function cookieString(setCookieHeader = []) {
  return setCookieHeader.map((c) => c.split(';')[0]).join('; ');
}

function testWhatsAppNoPricingFormat() {
  const url = buildWhatsAppUrl('918124754600', {
    itemLines: ['- Veg Meals x 100', '- Chicken Biryani x 50'],
    eventTypeLine: 'Event Type: Wedding',
    estimatedTotalText: 'Estimated Total: ₹99,999 (should be ignored)',
    eventSummaryLine: 'Event Date: 2027-01-15 / Location: Ondipudur / Guests: 150 / Name: Aravind',
    notes: 'Banana leaf spread'
  });
  const text = decodeURIComponent(url.split('?text=')[1]);
  assert(!text.includes('₹'), 'WhatsApp message must never include ₹');
  assert(!/estimated total|approximate|excludes gst|99,999/i.test(text), 'WhatsApp message must exclude all totals/prices');
  assert(text.includes('- Veg Meals x 100') && text.includes('- Chicken Biryani x 50'));
  assert(text.includes('Please share the price quotation.'), 'WhatsApp message must end with quotation request');

  const pkgUrl = buildWhatsAppUrl('918124754600', {
    packageLine: 'Selected Package: Kongu Heritage Veg Feast',
    eventTypeLine: 'Event Type: Wedding',
    eventSummaryLine: 'Event Date: 2027-01-15 / Location: Ondipudur / Guests: 150 / Name: Aravind'
  });
  const pkgText = decodeURIComponent(pkgUrl.split('?text=')[1]);
  assert(!pkgText.includes('₹') && !/guest\)/i.test(pkgText), 'Package WhatsApp message must exclude rate/guest');
  assert(pkgText.includes('Selected Package: Kongu Heritage Veg Feast'));
}

async function testPublicHtmlFreeOfPricingAndTamperedApiAndEmptyBooking() {
  // Confirm idempotent migration reruns cleanly with 0 remaining modifications
  const migAgain = await runNullablePricingMigration();
  assert.strictEqual(migAgain.modified.length, 0, 'Nullable pricing migration must be idempotent');

  const app = require('../server');
  const prevTrustProxy = app.get('trust proxy');
  app.set('trust proxy', 1);
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = srv.address().port;

  const testPhone = '9876544401';
  let createdEnquiryId = null;
  let createdBookingId = null;

  try {
    // 1. Rendered HTML checks across customer pages
    const checkedPages = ['/', '/menu', '/packages', '/quote', '/services', '/faq'];
    for (const p of checkedPages) {
      const res = await httpRequest(port, { path: p });
      assert.strictEqual(res.status, 200, `${p} returned ${res.status}`);
      assert(!res.body.includes('₹'), `${p} must NOT contain rupee symbol ₹`);
      assert(!/\b(price|estimate|estimated|per\s*-?\s*head|gst|priceRange)\b/i.test(res.body), `${p} must NOT contain price/estimate/GST/per-head wording`);
    }

    // 2. Tampered enquiry POST with fake prices & totals ignores fake values, stores NULL, rejects inactive item
    const menuGet = await httpRequest(port, { path: '/menu' });
    const pubCookie = cookieString(menuGet.headers['set-cookie']);
    const pubCsrf = extractCsrf(menuGet.body);

    // Reject inactive/unknown dish
    const inactiveRes = await httpRequest(port, {
      method: 'POST',
      path: '/api/enquiries',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: pubCookie,
        'x-csrf-token': pubCsrf,
        'X-Forwarded-For': '198.51.111.10'
      },
      body: JSON.stringify({
        name: 'Tamper Checker',
        phone: testPhone,
        event_type: 'Wedding',
        event_date: getTodayIstDateString(),
        location: 'Ondipudur, Coimbatore',
        guests: 100,
        items: [{ menu_item_id: 999999, quantity: 10, price: 1 }],
        estimated_total: 1
      })
    });
    assert.strictEqual(inactiveRes.status, 400, 'Unknown/inactive dish must still be rejected');

    // Valid active items with tampered price fields -> succeeds, ignores price fields, stores NULL
    const okRes = await httpRequest(port, {
      method: 'POST',
      path: '/api/enquiries',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: pubCookie,
        'x-csrf-token': pubCsrf,
        'X-Forwarded-For': '198.51.111.11'
      },
      body: JSON.stringify({
        name: 'No Price Enquirer',
        phone: testPhone,
        event_type: 'Wedding',
        event_date: getTodayIstDateString(),
        location: 'Ondipudur, Coimbatore',
        guests: 150,
        notes: 'Banana leaf preferred',
        estimated_total: 12345,
        total: 99,
        items: [
          { menu_item_id: 6, quantity: 150, price: 1, unit_price: 2 },
          { menu_item_id: 7, quantity: 100, price: 3 }
        ]
      })
    });
    assert.strictEqual(okRes.status, 201, `Expected 201, got ${okRes.status}: ${okRes.body}`);
    const okJson = JSON.parse(okRes.body);
    assert.strictEqual(okJson.ok, true);
    assert.strictEqual(typeof okJson.estimatedTotal, 'undefined', 'API JSON must not return estimatedTotal');
    createdEnquiryId = okJson.enquiryId;

    const waText = decodeURIComponent(okJson.whatsappUrl.split('?text=')[1]);
    assert(!waText.includes('₹') && !waText.includes('12345') && !/estimated total/i.test(waText));
    assert(waText.includes('Veg Meals x 150') && waText.includes('Chicken Biryani x 100'));
    assert(waText.includes('Please share the price quotation.'));

    const [savedEnq] = await query('SELECT estimated_total FROM enquiries WHERE id = ?', [createdEnquiryId]);
    assert.strictEqual(savedEnq.estimated_total, null, 'enquiries.estimated_total must be NULL (fake client value ignored)');
    const savedItems = await query('SELECT unit_price FROM enquiry_items WHERE enquiry_id = ?', [createdEnquiryId]);
    assert(savedItems.length === 2 && savedItems.every((r) => r.unit_price === null), 'enquiry_items.unit_price must be NULL');

    // 3. Admin booking conversion works with empty total_amount (optional private owner field)
    const loginGet = await httpRequest(port, { path: '/admin/login' });
    let adminCookie = cookieString(loginGet.headers['set-cookie']);
    const loginCsrf = extractCsrf(loginGet.body);

    const loginPost = await httpRequest(port, {
      method: 'POST',
      path: '/admin/login',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: adminCookie,
        'X-Forwarded-For': '198.51.111.12'
      },
      body: new URLSearchParams({
        _csrf: loginCsrf,
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD
      }).toString()
    });
    assert.strictEqual(loginPost.status, 302);
    if (loginPost.headers['set-cookie']) adminCookie = cookieString(loginPost.headers['set-cookie']);

    const detGet = await httpRequest(port, {
      path: `/admin/enquiries/${createdEnquiryId}`,
      headers: { Cookie: adminCookie }
    });
    assert.strictEqual(detGet.status, 200);
    assert(!detGet.body.includes('Not estimated') && !detGet.body.includes('Unit Price'));
    const convCsrf = extractCsrf(detGet.body);

    const convPost = await httpRequest(port, {
      method: 'POST',
      path: `/admin/enquiries/${createdEnquiryId}/convert`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: adminCookie
      },
      body: new URLSearchParams({
        _csrf: convCsrf,
        event_date: getTodayIstDateString(),
        location: 'Ondipudur Hall',
        guests: '150',
        total_amount: '',
        advance_amount: ''
      }).toString()
    });
    assert.strictEqual(convPost.status, 302);
    assert(convPost.headers.location.startsWith('/admin/bookings/'), `Expected booking redirect, got ${convPost.headers.location}`);
    createdBookingId = Number(convPost.headers.location.split('/').pop());

    const [bk] = await query('SELECT total_amount, advance_amount, balance_amount FROM bookings WHERE id = ?', [createdBookingId]);
    assert.strictEqual(Number(bk.total_amount), 0);
    assert.strictEqual(Number(bk.advance_amount), 0);
    assert.strictEqual(Number(bk.balance_amount), 0);
  } finally {
    app.set('trust proxy', prevTrustProxy);
    if (createdBookingId) await query('DELETE FROM bookings WHERE id = ?', [createdBookingId]);
    if (createdEnquiryId) {
      await query('DELETE FROM enquiry_items WHERE enquiry_id = ?', [createdEnquiryId]);
      await query('DELETE FROM enquiries WHERE id = ?', [createdEnquiryId]);
    }
    await query('DELETE FROM customers WHERE phone = ?', [testPhone]);
    await new Promise((r) => srv.close(r));
  }
}

async function runNoPricingTests() {
  testWhatsAppNoPricingFormat();
  await testPublicHtmlFreeOfPricingAndTamperedApiAndEmptyBooking();
  console.log('No-Pricing checks (idempotent migration, zero customer ₹/price/estimate/GST, tampered API, empty booking total): OK');
}

module.exports = { runNoPricingTests };
