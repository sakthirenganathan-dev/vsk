'use strict';

const assert = require('assert');
const { spawnSync } = require('child_process');
const path = require('path');
const http = require('http');
const { query, withTransaction } = require('../src/config/db');
const { config } = require('../src/config/env');
const { localized } = require('../src/utils/i18n');
const { buildWhatsAppUrl } = require('../src/utils/whatsapp');
const { runBilingualColumnsMigration } = require('../database/migrations/004_bilingual_tamil_columns');

const ROOT = path.resolve(__dirname, '..');

function requestWithJar(port, { method = 'GET', reqPath = '/', headers = {}, body = null, jar = null }) {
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
            if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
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

function extractMetaCsrf(html) {
  const m = html.match(/<meta name="csrf-token" content="([^"]+)"/);
  return m ? m[1] : '';
}

function extractFormCsrf(html) {
  const m = html.match(/name="_csrf"\s+value="([^"]+)"/);
  return m ? m[1] : '';
}

function getTodayIst() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

async function loginAdmin(port) {
  const jar = new Map();
  const loginPage = await requestWithJar(port, {
    reqPath: '/admin/login',
    jar
  });
  const csrf = extractFormCsrf(loginPage.body);
  assert(csrf, 'Missing login CSRF token');
  const res = await requestWithJar(port, {
    method: 'POST',
    reqPath: '/admin/login',
    jar,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      _csrf: csrf,
      next: '/admin',
      email: config.adminSeed.email,
      password: config.adminSeed.password
    }).toString()
  });
  assert.strictEqual(res.status, 302, 'Admin login should succeed');
  return jar;
}

async function cleanupPhonesAndMenuIds(phones, createdDishIds) {
  if (createdDishIds.length > 0) {
    for (const id of createdDishIds) {
      await query('DELETE FROM enquiry_items WHERE menu_item_id = ?', [id]);
      await query('DELETE FROM menu_items WHERE id = ?', [id]);
    }
  }
  for (const phone of phones) {
    const custRows = await query('SELECT id FROM customers WHERE phone = ?', [phone]);
    for (const c of custRows) {
      await query(
        'DELETE ei FROM enquiry_items ei INNER JOIN enquiries e ON e.id = ei.enquiry_id WHERE e.customer_id = ?',
        [c.id]
      );
      await query('DELETE FROM bookings WHERE customer_id = ?', [c.id]);
      await query('DELETE FROM enquiries WHERE customer_id = ?', [c.id]);
      await query('DELETE FROM customers WHERE id = ?', [c.id]);
    }
  }
}

async function testMigrationAndSeedSafety() {
  const res1 = await runBilingualColumnsMigration();
  const res2 = await runBilingualColumnsMigration();
  assert.strictEqual(res2.addedColumns.length, 0, '2nd migration run must add zero columns');
  assert.strictEqual(res2.insertedSettings, 0, '2nd migration run must insert zero settings');
  void res1;

  const prodSeed = spawnSync(process.execPath, [path.join(ROOT, 'database', 'seedDemo.js')], {
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: 'production', BASE_URL: 'https://example.com', TRUST_PROXY: '1' },
    encoding: 'utf8'
  });
  assert.notStrictEqual(prodSeed.status, 0, 'db:seed-demo must refuse NODE_ENV=production');
  assert(
    /production/i.test(`${prodSeed.stdout}${prodSeed.stderr}`),
    'db:seed-demo refusal output must mention production'
  );
  console.log('PASS [DB-Ta-1] Migration 004 idempotency & db:seed-demo production refusal verified');
}

function testLocalizedHelperAndWhatsAppTamilCap() {
  assert.strictEqual(localized({ name: 'Veg Meals', name_ta: 'சைவ விருந்து' }, 'name', 'ta'), 'சைவ விருந்து');
  assert.strictEqual(localized({ name: 'Veg Meals', name_ta: '' }, 'name', 'ta'), 'Veg Meals');
  assert.strictEqual(localized({ name: 'Veg Meals', name_ta: null }, 'name', 'ta'), 'Veg Meals');
  assert.strictEqual(localized({ name: 'Veg Meals', name_ta: 'சைவ விருந்து' }, 'name', 'en'), 'Veg Meals');

  const thousandTamilNotes = 'அ'.repeat(1000);
  const taEventSummary = 'தேதி: 2026-12-30 / இடம்: Ondipudur, Coimbatore / நபர்கள்: 200 / பெயர்: Karthik';

  // A. 10 realistic English dish names + short notes under Tamil must fit 100% completely under 1800
  const tenEnglishItems = [
    '- Traditional Kongu Tiffin Combo x 50',
    '- Ghee Pongal & Medu Vada x 50',
    '- Chicken 65 x 50',
    '- Gobi Manchurian Dry x 50',
    '- Paneer Tikka Skewers x 50',
    '- Veg Meals x 50',
    '- Chicken Biryani x 50',
    '- Mutton Curry x 50',
    '- Gulab Jamun x 50',
    '- Elaneer Payasam x 50'
  ];
  const tenUrl = buildWhatsAppUrl('918124754600', {
    lang: 'ta',
    enquiryId: 215,
    itemLines: tenEnglishItems,
    eventTypeLine: 'நிகழ்வு: Wedding',
    eventSummaryLine: taEventSummary,
    notes: 'Banana leaf spread'
  }, 1800);
  assert(tenUrl.length <= 1800, `10 Tamil-enquiry dishes with short notes must fit <= 1800 (got ${tenUrl.length})`);
  const decodedTen = decodeURIComponent(tenUrl.split('?text=')[1]);
  assert(decodedTen.includes('விசாரணை #215'), 'Enquiry ref must appear in Tamil WA message');
  for (const line of tenEnglishItems) {
    assert(decodedTen.includes(line), `10-dish message must include full line: ${line}`);
  }
  assert(decodedTen.includes('விலைப்புள்ளி பகிரவும்.'), 'Short Tamil footer must fit in 10-dish message');

  // B. 30 overflowing English dishes + long Tamil notes -> valid URL <= 1800, reference kept, "+N more" exact,
  //    event type / date / guests / name kept, notes trimmed first, no broken UTF-8 code points
  const thirtyDescriptiveItems = Array.from(
    { length: 30 },
    (_, idx) => `- Kongu Special Catering Heritage Dish Item ${idx + 1} x 25`
  );
  const cappedUrl = buildWhatsAppUrl('918124754600', {
    lang: 'ta',
    enquiryId: 215,
    itemLines: thirtyDescriptiveItems,
    eventTypeLine: 'நிகழ்வு: Wedding',
    eventSummaryLine: taEventSummary,
    notes: thousandTamilNotes
  }, 1800);

  assert(cappedUrl.startsWith('https://wa.me/918124754600?text='), 'Should start with wa.me base');
  assert(cappedUrl.length <= 1800, `URL length ${cappedUrl.length} must stay <= 1800`);
  const decodedCapped = decodeURIComponent(cappedUrl.split('?text=')[1]);
  assert(!decodedCapped.includes('\uFFFD'), 'Decoded Tamil text must contain zero replacement characters');
  assert(decodedCapped.includes('வணக்கம் VKS Catering'), 'Should include Tamil greeting');
  assert(decodedCapped.includes('விசாரணை #215'), 'Enquiry reference must never be dropped');
  assert(decodedCapped.includes('நிகழ்வு: Wedding'), 'Event type must never be dropped');
  assert(
    decodedCapped.includes('தேதி: 2026-12-30') &&
      decodedCapped.includes('நபர்கள்: 200') &&
      decodedCapped.includes('பெயர்: Karthik'),
    'Event date, guests, and name must never be dropped'
  );
  assert(!decodedCapped.includes('அ'.repeat(50)), '1000-char Tamil notes must be trimmed first');

  const keptLines = decodedCapped.split('\n').filter((l) => l.startsWith('- Kongu Special Catering Heritage Dish Item '));
  assert(keptLines.length >= 10 && keptLines.length < 30, `Expected 10..29 kept dishes, got ${keptLines.length}`);
  const expectedMore = 30 - keptLines.length;
  const moreMatch = decodedCapped.match(/^\+(\d+) மேலும், விசாரணை #215 பார்க்கவும்$/m);
  assert(moreMatch, `Expected '+N மேலும், விசாரணை #215 பார்க்கவும்' suffix in:\n${decodedCapped}`);
  assert.strictEqual(Number(moreMatch[1]), expectedMore, `Expected +${expectedMore} more count, got ${moreMatch[1]}`);

  // C. English-mode messages remain unchanged apart from the Enquiry #ID line near the top
  const enMenuUrl = buildWhatsAppUrl('918124754600', {
    lang: 'en',
    enquiryId: 215,
    itemLines: ['- Veg Meals x 100', '- Chicken Biryani x 50'],
    eventSummaryLine: 'Event Date: 2026-12-30 / Location: Ondipudur / Guests: 150 / Name: Ravi',
    notes: 'No onion garlic'
  });
  const enMenuDecoded = decodeURIComponent(enMenuUrl.split('?text=')[1]);
  assert.strictEqual(
    enMenuDecoded,
    [
      'Hello VKS Catering, I would like to enquire about catering.',
      'Enquiry #215',
      'Selected Items:',
      '- Veg Meals x 100',
      '- Chicken Biryani x 50',
      'Event Date: 2026-12-30 / Location: Ondipudur / Guests: 150 / Name: Ravi',
      'Notes: No onion garlic',
      'Please share the price quotation.'
    ].join('\n'),
    'English menu message must match original lines apart from Enquiry #215'
  );

  const enPkgUrl = buildWhatsAppUrl('918124754600', {
    lang: 'en',
    enquiryId: 215,
    packageLine: 'Selected Package: Kongu Heritage Veg Feast',
    eventTypeLine: 'Event Type: Wedding',
    eventSummaryLine: 'Event Date: 2026-12-30 / Location: Ondipudur / Guests: 150 / Name: Ravi',
    notes: ''
  });
  const enPkgDecoded = decodeURIComponent(enPkgUrl.split('?text=')[1]);
  assert.strictEqual(
    enPkgDecoded,
    [
      'Hello VKS Catering, I would like to enquire about catering.',
      'Enquiry #215',
      'Selected Package: Kongu Heritage Veg Feast',
      'Event Type: Wedding',
      'Event Date: 2026-12-30 / Location: Ondipudur / Guests: 150 / Name: Ravi',
      'Please share the price quotation.'
    ].join('\n'),
    'English package message must match original lines apart from Enquiry #215'
  );

  console.log('PASS [DB-Ta-2] localized(), English snapshot WA lines, ref #ID, +N count & 10/30-dish Tamil WA cap verified');
}

async function runBilingualDbTests() {
  await testMigrationAndSeedSafety();
  testLocalizedHelperAndWhatsAppTamilCap();

  const app = require('../server');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  const createdDishIds = [];
  const createdPhones = ['9894011223', '9894011224', '9894011225'];
  const originalSettings = await query(
    "SELECT `key`, value FROM settings WHERE `key` IN ('tagline_ta', 'address_ta', 'hours_ta')"
  );

  try {
    const jar = await loginAdmin(port);

    // 1. Admin creates a dish WITHOUT name_ta -> check English fallback on /ta/menu, Missing Tamil filter
    const cats = await query("SELECT id FROM categories WHERE status = 'active' ORDER BY sort_order ASC LIMIT 1");
    assert(cats.length > 0, 'Need an active category');
    const catId = cats[0].id;

    const addFormRes = await requestWithJar(port, { reqPath: '/admin/menu/new', jar });
    const addCsrf = extractFormCsrf(addFormRes.body);
    const noTaDishName = `Bilingual Fallback Test Dish ${Date.now()}`;
    const createNoTa = await requestWithJar(port, {
      method: 'POST',
      reqPath: '/admin/menu',
      jar,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        _csrf: addCsrf,
        name: noTaDishName,
        name_ta: '',
        category_id: String(catId),
        description: 'Temporary test dish without Tamil name.',
        description_ta: '',
        is_veg: '1',
        meal_type: 'lunch',
        status: 'active',
        sort_order: '999'
      }).toString()
    });
    assert.strictEqual(createNoTa.status, 302, 'Create dish without Tamil should redirect');
    const [noTaRow] = await query('SELECT id FROM menu_items WHERE name = ?', [noTaDishName]);
    assert(noTaRow, 'Created dish must exist in DB');
    createdDishIds.push(noTaRow.id);

    // Public /ta/menu shows English fallback when name_ta is null/empty
    const taMenuHtml1 = (await requestWithJar(port, { reqPath: '/ta/menu' })).body;
    assert(taMenuHtml1.includes(noTaDishName), 'Empty name_ta must fall back to English on /ta/menu');

    // Admin Missing Tamil filter includes it, Has Tamil filter excludes it
    const missingAdminRes = await requestWithJar(port, { reqPath: '/admin/menu?tamil=missing', jar });
    assert(missingAdminRes.body.includes(noTaDishName), 'Missing Tamil filter must list dish without name_ta');
    const presentAdminRes = await requestWithJar(port, { reqPath: '/admin/menu?tamil=present', jar });
    assert(!presentAdminRes.body.includes(noTaDishName), 'Has Tamil filter must exclude dish without name_ta');

    // 2. Update that dish WITH Tamil name & Tamil description
    const taTestDishName = 'தனிப்பயன் சோதனை உணவு';
    const editFormRes = await requestWithJar(port, { reqPath: `/admin/menu/${noTaRow.id}/edit`, jar });
    const editCsrf = extractFormCsrf(editFormRes.body);
    const updWithTa = await requestWithJar(port, {
      method: 'POST',
      reqPath: `/admin/menu/${noTaRow.id}`,
      jar,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        _csrf: editCsrf,
        name: noTaDishName,
        name_ta: taTestDishName,
        category_id: String(catId),
        description: 'Temporary test dish with Tamil translation.',
        description_ta: 'தமிழில் சோதனை உணவு விளக்கம்.',
        is_veg: '1',
        meal_type: 'lunch',
        status: 'active',
        sort_order: '999'
      }).toString()
    });
    assert.strictEqual(updWithTa.status, 302);

    const taMenuHtml2 = (await requestWithJar(port, { reqPath: '/ta/menu' })).body;
    const enMenuHtml2 = (await requestWithJar(port, { reqPath: '/menu' })).body;
    assert(taMenuHtml2.includes(taTestDishName), '/ta/menu must render Tamil dish name once set');
    assert(enMenuHtml2.includes(noTaDishName), '/menu must still render English dish name');

    // Dual-language search attribute check + admin search in Tamil
    assert(enMenuHtml2.includes(`data-search="${noTaDishName.toLowerCase()} ${taTestDishName.toLowerCase()}`), 'English /menu data-search must include both English and Tamil names');
    assert(taMenuHtml2.includes(taTestDishName.toLowerCase()) && taMenuHtml2.includes(noTaDishName.toLowerCase()), 'Tamil /ta/menu data-search must include both English and Tamil names');
    const adminSearchTa = await requestWithJar(port, { reqPath: `/admin/menu?q=${encodeURIComponent('தனிப்பயன்')}`, jar });
    assert(adminSearchTa.body.includes(noTaDishName), 'Admin menu search must match Tamil name_ta');

    // Clear name_ta via edit -> /ta/menu reverts to English fallback
    const editFormRes2 = await requestWithJar(port, { reqPath: `/admin/menu/${noTaRow.id}/edit`, jar });
    const editCsrf2 = extractFormCsrf(editFormRes2.body);
    await requestWithJar(port, {
      method: 'POST',
      reqPath: `/admin/menu/${noTaRow.id}`,
      jar,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        _csrf: editCsrf2,
        name: noTaDishName,
        name_ta: '',
        category_id: String(catId),
        description: 'Temporary test dish reverted to English fallback.',
        description_ta: '',
        is_veg: '1',
        meal_type: 'lunch',
        status: 'active',
        sort_order: '999'
      }).toString()
    });
    const taMenuHtml3 = (await requestWithJar(port, { reqPath: '/ta/menu' })).body;
    assert(!taMenuHtml3.includes(taTestDishName), 'Cleared name_ta must disappear from /ta/menu');
    assert(taMenuHtml3.includes(noTaDishName), 'Cleared name_ta must fall back to English on /ta/menu');

    // 3. Re-add a dish with Tamil name to test Tamil Menu Enquiry + tampered client item names + tampered lang
    const editFormRes3 = await requestWithJar(port, { reqPath: `/admin/menu/${noTaRow.id}/edit`, jar });
    await requestWithJar(port, {
      method: 'POST',
      reqPath: `/admin/menu/${noTaRow.id}`,
      jar,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        _csrf: extractFormCsrf(editFormRes3.body),
        name: noTaDishName,
        name_ta: taTestDishName,
        category_id: String(catId),
        description: 'Temporary test dish for enquiry testing.',
        description_ta: 'தமிழ் விசாரணை சோதனை.',
        is_veg: '1',
        meal_type: 'lunch',
        status: 'active',
        sort_order: '999'
      }).toString()
    });

    const pubJar = new Map();
    const taMenuPage = await requestWithJar(port, {
      reqPath: '/ta/menu',
      jar: pubJar
    });
    const pubCsrf = extractMetaCsrf(taMenuPage.body);
    assert(pubCsrf, 'Missing CSRF on /ta/menu');

    const enqTaRes = await requestWithJar(port, {
      method: 'POST',
      reqPath: '/api/enquiries',
      jar: pubJar,
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': pubCsrf
      },
      body: JSON.stringify({
        lang: 'ta',
        name: 'Arjun Test',
        phone: '9894011223',
        event_type: 'Wedding',
        event_date: getTodayIst(),
        location: 'Ondipudur',
        guests: 120,
        notes: 'Tamil menu test',
        website: '',
        items: [{ menu_item_id: noTaRow.id, quantity: 50, name: 'FAKE TAMPERED NAME' }]
      })
    });
    assert.strictEqual(enqTaRes.status, 201, `Tamil enquiry should return 201, got ${enqTaRes.body}`);
    const enqTaJson = JSON.parse(enqTaRes.body);
    assert.strictEqual(enqTaJson.ok, true);

    const [savedEnq] = await query('SELECT id, lang FROM enquiries WHERE id = ?', [enqTaJson.enquiryId]);
    assert.strictEqual(savedEnq.lang, 'ta', 'Enquiry row must store lang=ta');
    const [savedItem] = await query('SELECT item_name FROM enquiry_items WHERE enquiry_id = ?', [enqTaJson.enquiryId]);
    assert.strictEqual(savedItem.item_name, noTaDishName, 'enquiry_items.item_name must store ENGLISH DB snapshot, ignoring client name');
    const decodedWaTa = decodeURIComponent(enqTaJson.whatsappUrl.split('?text=')[1]);
    assert(decodedWaTa.includes('வணக்கம் VKS Catering'), 'WhatsApp message must use Tamil greeting');
    assert(decodedWaTa.includes(`விசாரணை #${enqTaJson.enquiryId}`), 'WhatsApp message must include enquiry reference #ID');
    assert(decodedWaTa.includes('உணவுகள்:'), 'WhatsApp message must use short Tamil selected-items label');
    assert(decodedWaTa.includes(`${noTaDishName} x 50`), 'WhatsApp message must contain English dish snapshot name');
    assert(!decodedWaTa.includes(taTestDishName), 'WhatsApp message must use English dish name rather than Tamil dish name');
    assert(!decodedWaTa.includes('FAKE TAMPERED NAME'), 'WhatsApp message must never use tampered client dish name');

    // Duplicate-submit guard within 60s returns the SAME enquiry reference in WhatsApp URL
    const dupEnqTaRes = await requestWithJar(port, {
      method: 'POST',
      reqPath: '/api/enquiries',
      jar: pubJar,
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': pubCsrf
      },
      body: JSON.stringify({
        lang: 'ta',
        name: 'Arjun Test',
        phone: '9894011223',
        event_type: 'Wedding',
        event_date: getTodayIst(),
        location: 'Ondipudur',
        guests: 120,
        notes: 'Tamil menu test',
        website: '',
        items: [{ menu_item_id: noTaRow.id, quantity: 50 }]
      })
    });
    assert.strictEqual(dupEnqTaRes.status, 200, 'Duplicate submit must return 200');
    const dupEnqTaJson = JSON.parse(dupEnqTaRes.body);
    assert.strictEqual(dupEnqTaJson.deduplicated, true);
    assert.strictEqual(dupEnqTaJson.enquiryId, enqTaJson.enquiryId);
    const decodedDupWa = decodeURIComponent(dupEnqTaJson.whatsappUrl.split('?text=')[1]);
    assert(decodedDupWa.includes(`விசாரணை #${enqTaJson.enquiryId}`), 'Deduplicated WhatsApp URL must contain same enquiry reference');

    // Admin shows TA badge & English item_name
    const adminEnqList = (await requestWithJar(port, { reqPath: '/admin/enquiries', jar })).body;
    assert(adminEnqList.includes(`#${enqTaJson.enquiryId}`), 'Admin enquiries list shows new Tamil enquiry');
    const adminEnqDetail = (await requestWithJar(port, { reqPath: `/admin/enquiries/${enqTaJson.enquiryId}`, jar })).body;
    assert(adminEnqDetail.includes('>TA<'), 'Admin enquiry detail shows TA badge');
    assert(adminEnqDetail.includes(noTaDishName), 'Admin enquiry detail shows English item_name snapshot');

    // 4. Tampered lang values ("fr", "../x", huge string) fall back to "en"
    for (const [idx, badLang] of ['fr', '../x', 'a'.repeat(500)].entries()) {
      const testPhone = idx === 0 ? '9894011224' : idx === 1 ? '9894011225' : '9894011224';
      const badRes = await requestWithJar(port, {
        method: 'POST',
        reqPath: '/api/quotes',
        jar: pubJar,
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': pubCsrf
        },
        body: JSON.stringify({
          lang: badLang,
          name: `Tamper Lang ${idx}`,
          phone: testPhone,
          event_type: 'Corporate Event',
          event_date: getTodayIst(),
          location: 'RS Puram',
          guests: 80 + idx * 10,
          notes: '',
          website: ''
        })
      });
      assert.strictEqual(badRes.status, 201, `Tampered lang '${String(badLang).slice(0, 12)}' must fall back safely`);
      const badJson = JSON.parse(badRes.body);
      const [badRow] = await query('SELECT lang FROM enquiries WHERE id = ?', [badJson.enquiryId]);
      assert.strictEqual(badRow.lang, 'en', `Tampered lang must store 'en' in DB`);
      const badWa = decodeURIComponent(badJson.whatsappUrl.split('?text=')[1]);
      assert(badWa.startsWith('Hello VKS Catering'), 'Tampered lang must fall back to English WhatsApp text');
    }

    // 5. Reviews stay untranslated (verbatim) on both /reviews and /ta/reviews
    const approvedReviews = await query("SELECT customer_name, review FROM reviews WHERE status = 'approved' LIMIT 1");
    if (approvedReviews.length > 0) {
      const revHtmlEn = (await requestWithJar(port, { reqPath: '/reviews' })).body;
      const revHtmlTa = (await requestWithJar(port, { reqPath: '/ta/reviews' })).body;
      assert(revHtmlEn.includes(approvedReviews[0].review.slice(0, 30)));
      assert(revHtmlTa.includes(approvedReviews[0].review.slice(0, 30)), 'User reviews must appear verbatim in Tamil view');
    }

    // 6. Admin settings save & clear tagline_ta + restore original
    const origMap = Object.fromEntries(originalSettings.map((r) => [r.key, r.value]));
    const setPage = await requestWithJar(port, { reqPath: '/admin/settings', jar });
    const setCsrf = extractFormCsrf(setPage.body);
    const currentSettings = Object.fromEntries(
      (await query('SELECT `key`, value FROM settings')).map((r) => [r.key, r.value])
    );
    const currentSocial = (await query('SELECT youtube, facebook, instagram, google_map FROM social_links LIMIT 1'))[0] || {};
    const tempTaglineTa = 'தற்காலிக தமிழ் வாசகம் சோதனை';
    const saveSetRes = await requestWithJar(port, {
      method: 'POST',
      reqPath: '/admin/settings',
      jar,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        _csrf: setCsrf,
        site_title: currentSettings.site_title || 'VKS Catering',
        tagline: currentSettings.tagline || 'Delicious Moments, Perfectly Served',
        tagline_ta: tempTaglineTa,
        phone: currentSettings.phone || '8124754600',
        phone_2: currentSettings.phone_2 || '',
        phone_3: currentSettings.phone_3 || '',
        email: currentSettings.email || 'info@vkscatering.in',
        address: currentSettings.address || '1, Pattaiyam Thottam, Nesavalar Colony Road, Ondipudur, Coimbatore - 641016.',
        address_ta: currentSettings.address_ta || '',
        hours: currentSettings.hours || 'Mon - Sun: 7:00 AM - 10:00 PM',
        hours_ta: currentSettings.hours_ta || '',
        whatsapp_number: currentSettings.whatsapp_number || '918124754600',
        map_embed: currentSettings.map_embed || 'https://www.google.com/maps/embed?pb=!1m18',
        instagram: currentSocial.instagram || '',
        facebook: currentSocial.facebook || '',
        youtube: currentSocial.youtube || '',
        google_map: currentSocial.google_map || ''
      }).toString()
    });
    assert.strictEqual(saveSetRes.status, 302);
    const taHomeHtml = (await requestWithJar(port, { reqPath: '/ta' })).body;
    assert(taHomeHtml.includes(tempTaglineTa), 'Updated tagline_ta must appear on /ta');

    // Also test clearing tagline_ta falls back to English tagline on /ta
    const setPage2 = await requestWithJar(port, { reqPath: '/admin/settings', jar });
    await requestWithJar(port, {
      method: 'POST',
      reqPath: '/admin/settings',
      jar,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        _csrf: extractFormCsrf(setPage2.body),
        site_title: currentSettings.site_title || 'VKS Catering',
        tagline: currentSettings.tagline || 'Delicious Moments, Perfectly Served',
        tagline_ta: '',
        phone: currentSettings.phone || '8124754600',
        phone_2: currentSettings.phone_2 || '',
        phone_3: currentSettings.phone_3 || '',
        email: currentSettings.email || 'info@vkscatering.in',
        address: currentSettings.address || '1, Pattaiyam Thottam, Nesavalar Colony Road, Ondipudur, Coimbatore - 641016.',
        address_ta: '',
        hours: currentSettings.hours || 'Mon - Sun: 7:00 AM - 10:00 PM',
        hours_ta: '',
        whatsapp_number: currentSettings.whatsapp_number || '918124754600',
        map_embed: currentSettings.map_embed || 'https://www.google.com/maps/embed?pb=!1m18',
        instagram: currentSocial.instagram || '',
        facebook: currentSocial.facebook || '',
        youtube: currentSocial.youtube || '',
        google_map: currentSocial.google_map || ''
      }).toString()
    });
    const taHomeFallbackHtml = (await requestWithJar(port, { reqPath: '/ta' })).body;
    assert(
      taHomeFallbackHtml.includes(currentSettings.tagline || 'Delicious Moments, Perfectly Served'),
      'Cleared tagline_ta must fall back to English tagline on /ta'
    );

    // Restore original settings immediately inside test
    await withTransaction(async (conn) => {
      for (const k of ['tagline_ta', 'address_ta', 'hours_ta']) {
        if (origMap[k] !== undefined) {
          await conn.execute('UPDATE settings SET value = ? WHERE `key` = ?', [origMap[k], k]);
        }
      }
    });

    console.log('PASS [DB-Ta-3] Bilingual catalog CRUD, fallback, dual search, Tamil enquiry & tampered lang verified');
  } finally {
    await new Promise((r) => server.close(r));
    // Restore original settings even if assertions failed midway
    await withTransaction(async (conn) => {
      for (const r of originalSettings) {
        await conn.execute('UPDATE settings SET value = ? WHERE `key` = ?', [r.value, r.key]);
      }
    });
    await cleanupPhonesAndMenuIds(createdPhones, createdDishIds);
  }
}

module.exports = { runBilingualDbTests };

if (require.main === module) {
  const { pool } = require('../src/config/db');
  runBilingualDbTests()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('BILINGUAL DB TEST FAILED:', err);
      try { await pool.end(); } catch (_) {}
      process.exit(1);
    });
}
