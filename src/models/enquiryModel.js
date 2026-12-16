'use strict';

const { query, withTransaction } = require('../config/db');
const { DEFAULT_LANG } = require('../config/i18n');
const { isAllowedLang } = require('../utils/i18n');

function sanitizeLang(raw) {
  const s = String(raw || '').trim();
  return isAllowedLang(s) ? s : DEFAULT_LANG;
}

class EnquiryValidationError extends Error {
  constructor(message, fieldErrors = {}, i18nMeta = null) {
    super(message);
    this.name = 'EnquiryValidationError';
    this.statusCode = 400;
    this.fieldErrors = fieldErrors;
    this.i18nMeta = i18nMeta;
  }
}

function buildCanonicalItemsKey(items) {
  return (items || [])
    .map((it) => `${Number(it.menuItemId)}:${Number(it.quantity)}`)
    .sort()
    .join('|');
}

async function upsertCustomerByPhone(conn, { name, phoneNormalized, email = null }) {
  const [custResult] = await conn.execute(
    `INSERT INTO customers (name, phone, email)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE
       id = LAST_INSERT_ID(id),
       name = VALUES(name),
       email = COALESCE(VALUES(email), email)`,
    [name, phoneNormalized, email || null]
  );
  const customerId = custResult.insertId;
  await conn.execute('SELECT id FROM customers WHERE id = ? FOR UPDATE', [customerId]);
  return customerId;
}

/**
 * Persist customer (atomic upsert by unique phone), enquiry, and enquiry_items in ONE MySQL transaction.
 * Authoritatively queries active menu_items prices from DB and prevents duplicate submits within 60 seconds.
 */
async function createMenuEnquiryTransaction(payload) {
  return withTransaction(async (conn) => {
    // Deduplicate and merge quantities by menu_item_id
    const qtyById = new Map();
    for (const entry of payload.items) {
      const id = Number(entry.menu_item_id);
      const qty = Number(entry.quantity);
      const nextQty = (qtyById.get(id) || 0) + qty;
      if (nextQty > 9999) {
        throw new EnquiryValidationError('Quantity per dish cannot exceed 9999.', {
          items: 'Quantity per dish must be between 1 and 9999.'
        });
      }
      qtyById.set(id, nextQty);
    }

    const itemIds = Array.from(qtyById.keys());
    if (itemIds.length === 0) {
      throw new EnquiryValidationError('Please select at least one dish.', {
        items: 'Select at least one dish with quantity 1 or more.'
      });
    }

    const placeholders = itemIds.map(() => '?').join(', ');
    const [dbItems] = await conn.execute(
      `SELECT m.id, m.name, m.name_ta
       FROM menu_items m
       INNER JOIN categories c ON c.id = m.category_id
       WHERE m.id IN (${placeholders}) AND m.status = ? AND c.status = ?`,
      [...itemIds, 'active', 'active']
    );

    if (dbItems.length !== itemIds.length) {
      throw new EnquiryValidationError(
        'One or more selected dishes are unavailable or inactive. Please refresh the menu.',
        { items: 'Some selected items are no longer active.' },
        { messageKey: 'forms.errors.itemsUnavailable', fieldErrorKeys: { items: 'forms.errors.itemsUnavailableField' } }
      );
    }

    const dbMap = new Map(dbItems.map((row) => [Number(row.id), row]));
    const snapshotItems = [];

    for (const id of itemIds) {
      const dbRow = dbMap.get(id);
      const quantity = qtyById.get(id);
      snapshotItems.push({
        menuItemId: id,
        itemName: dbRow.name,
        itemNameTa: dbRow.name_ta || null,
        quantity
      });
    }

    // Atomic upsert on UNIQUE(phone) + row lock for serialization
    const customerId = await upsertCustomerByPhone(conn, {
      name: payload.name,
      phoneNormalized: payload.phoneNormalized,
      email: null
    });

    // Double-submit guard: identical (phone, items, event_date) within 60 seconds
    const incomingKey = buildCanonicalItemsKey(snapshotItems);
    const [recentCandidates] = await conn.execute(
      `SELECT id, event_type, event_date, location, guests, message
       FROM enquiries
       WHERE customer_id = ? AND source = 'menu' AND event_date <=> ?
         AND created_at >= (NOW() - INTERVAL 60 SECOND)
       ORDER BY id DESC
       LIMIT 10`,
      [customerId, payload.eventDate]
    );

    for (const cand of recentCandidates) {
      const [candItems] = await conn.execute(
        `SELECT ei.menu_item_id AS menuItemId, ei.item_name AS itemName, m.name_ta AS itemNameTa, ei.quantity
         FROM enquiry_items ei
         LEFT JOIN menu_items m ON m.id = ei.menu_item_id
         WHERE ei.enquiry_id = ?
         ORDER BY ei.id ASC`,
        [cand.id]
      );
      if (buildCanonicalItemsKey(candItems) === incomingKey) {
        return {
          deduplicated: true,
          enquiryId: cand.id,
          customerId,
          snapshotItems: candItems,
          existingEnquiry: cand
        };
      }
    }

    const cleanLang = sanitizeLang(payload.lang);
    const [enqResult] = await conn.execute(
      `INSERT INTO enquiries
        (customer_id, package_id, event_type, event_date, location, guests, message, estimated_total, status, source, lang)
       VALUES (?, NULL, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [
        customerId,
        payload.eventType,
        payload.eventDate,
        payload.location,
        payload.guests,
        payload.notes || null,
        'new',
        'menu',
        cleanLang
      ]
    );

    const enquiryId = enqResult.insertId;

    for (const snap of snapshotItems) {
      await conn.execute(
        `INSERT INTO enquiry_items
          (enquiry_id, menu_item_id, item_name, quantity, unit_price)
         VALUES (?, ?, ?, ?, NULL)`,
        [enquiryId, snap.menuItemId, snap.itemName, snap.quantity]
      );
    }

    return {
      deduplicated: false,
      enquiryId,
      customerId,
      snapshotItems
    };
  });
}

/**
 * Persist customer (atomic upsert by unique phone) and quote/package enquiry in ONE MySQL transaction.
 * Sets package_id FK, retains "[Package: ...]" text, and guards against double submits within 60 seconds.
 */
async function createQuoteEnquiryTransaction(payload) {
  return withTransaction(async (conn) => {
    let packageDetails = null;

    if (payload.packageId) {
      const [pkgRows] = await conn.execute(
        'SELECT id, name, name_ta, min_guests FROM packages WHERE id = ? AND status = ? LIMIT 1',
        [payload.packageId, 'active']
      );
      if (pkgRows.length === 0) {
        throw new EnquiryValidationError(
          'The selected catering package is unavailable. Please refresh and choose again.',
          { package_id: 'Selected package is inactive or missing.' },
          { messageKey: 'forms.errors.packageUnavailable', fieldErrorKeys: { package_id: 'forms.errors.packageUnavailableField' } }
        );
      }
      packageDetails = pkgRows[0];
    }

    const customerId = await upsertCustomerByPhone(conn, {
      name: payload.name,
      phoneNormalized: payload.phoneNormalized,
      email: payload.email || null
    });

    const source = payload.source || 'quote';
    const pkgId = packageDetails ? Number(packageDetails.id) : null;
    const storedMessage = packageDetails
      ? `[Package: ${packageDetails.name}]${payload.notes ? ' ' + payload.notes : ''}`
      : (payload.notes || null);

    // Double-submit guard: require truly identical submission (phone, source, package_id, event_date, event_type, location, guests, message) within 60s
    const [recentQuote] = await conn.execute(
      `SELECT id, event_type, event_date, location, guests, message, package_id
       FROM enquiries
       WHERE customer_id = ?
         AND source = ?
         AND package_id <=> ?
         AND event_date <=> ?
         AND event_type = ?
         AND location = ?
         AND guests = ?
         AND message <=> ?
         AND created_at >= (NOW() - INTERVAL 60 SECOND)
       ORDER BY id DESC
       LIMIT 1`,
      [customerId, source, pkgId, payload.eventDate, payload.eventType, payload.location, payload.guests, storedMessage]
    );

    if (recentQuote.length > 0) {
      const existing = recentQuote[0];
      return {
        deduplicated: true,
        enquiryId: existing.id,
        customerId,
        packageDetails,
        existingEnquiry: existing
      };
    }

    const cleanLang = sanitizeLang(payload.lang);
    const [enqResult] = await conn.execute(
      `INSERT INTO enquiries
        (customer_id, package_id, event_type, event_date, location, guests, message, estimated_total, status, source, lang)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [
        customerId,
        pkgId,
        payload.eventType,
        payload.eventDate,
        payload.location,
        payload.guests,
        storedMessage,
        'new',
        source,
        cleanLang
      ]
    );

    return {
      deduplicated: false,
      enquiryId: enqResult.insertId,
      customerId,
      packageDetails
    };
  });
}

async function getDashboardStats(todayIst) {
  const [enqRows, bookRows, revRows] = await Promise.all([
    query(
      `SELECT COUNT(*) AS totalEnquiries,
              SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS newEnquiries
       FROM enquiries`
    ),
    query(
      `SELECT COUNT(*) AS totalBookings,
              SUM(CASE WHEN status = 'confirmed' AND event_date >= ? THEN 1 ELSE 0 END) AS upcomingEvents,
              COALESCE(SUM(CASE WHEN status IN ('confirmed', 'completed') THEN total_amount ELSE 0 END), 0) AS totalRevenue,
              COALESCE(SUM(CASE WHEN status IN ('confirmed', 'completed') THEN advance_amount ELSE 0 END), 0) AS collectedAdvance
       FROM bookings`,
      [todayIst]
    ),
    query('SELECT COUNT(*) AS pendingReviews FROM reviews WHERE status = ?', ['pending'])
  ]);

  const e = enqRows[0] || {};
  const b = bookRows[0] || {};
  const r = revRows[0] || {};
  return {
    totalEnquiries: Number(e.totalEnquiries || 0),
    newEnquiries: Number(e.newEnquiries || 0),
    upcomingEvents: Number(b.upcomingEvents || 0),
    totalBookings: Number(b.totalBookings || 0),
    totalRevenue: Number(b.totalRevenue || 0),
    collectedAdvance: Number(b.collectedAdvance || 0),
    pendingReviews: Number(r.pendingReviews || 0)
  };
}

async function getRecentEnquiries(limit = 8) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 8, 50));
  return query(
    `SELECT e.id, e.event_type, e.event_date, e.guests, e.status, e.source, e.lang, e.created_at,
            c.name AS customer_name, c.phone AS customer_phone
     FROM enquiries e
     INNER JOIN customers c ON c.id = e.customer_id
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT ${safeLimit}`
  );
}

async function listEnquiries({
  page = 1,
  limit = 20,
  q = '',
  status = 'all',
  source = 'all',
  dateFrom = '',
  dateTo = '',
  sort = 'created_desc'
}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
  const offset = (safePage - 1) * safeLimit;

  const where = [];
  const params = [];

  if (status && status !== 'all') {
    where.push('e.status = ?');
    params.push(status);
  }
  if (source && source !== 'all') {
    where.push('e.source = ?');
    params.push(source);
  }
  if (dateFrom) {
    where.push('e.event_date >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    where.push('e.event_date <= ?');
    params.push(dateTo);
  }
  if (q && q.trim()) {
    const like = `%${q.trim()}%`;
    where.push('(c.name LIKE ? OR c.phone LIKE ? OR e.location LIKE ?)');
    params.push(like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const SORT_MAP = {
    created_desc: 'e.created_at DESC, e.id DESC',
    created_asc: 'e.created_at ASC, e.id ASC',
    event_asc: 'e.event_date ASC, e.id DESC',
    event_desc: 'e.event_date DESC, e.id DESC'
  };
  const orderSql = SORT_MAP[sort] || SORT_MAP.created_desc;

  const countRows = await query(
    `SELECT COUNT(*) AS totalCount
     FROM enquiries e
     INNER JOIN customers c ON c.id = e.customer_id
     ${whereSql}`,
    params
  );
  const total = Number((countRows[0] && countRows[0].totalCount) || 0);
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));

  const rows = await query(
    `SELECT e.id, e.event_type, e.event_date, e.location, e.guests, e.status, e.source, e.lang, e.created_at,
            c.name AS customer_name, c.phone AS customer_phone
     FROM enquiries e
     INNER JOIN customers c ON c.id = e.customer_id
     ${whereSql}
     ORDER BY ${orderSql}
     LIMIT ${safeLimit} OFFSET ${offset}`,
    params
  );

  return {
    rows,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages
  };
}

async function getEnquiryById(id) {
  const rows = await query(
    `SELECT e.id, e.customer_id, e.event_type, e.event_date, e.location, e.guests,
            e.message, e.notes, e.status, e.source, e.lang, e.created_at,
            c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email
     FROM enquiries e
     INNER JOIN customers c ON c.id = e.customer_id
     WHERE e.id = ?
     LIMIT 1`,
    [Number(id)]
  );
  const enquiry = rows[0] || null;
  if (!enquiry) return null;

  const [items, bookings] = await Promise.all([
    query(
      `SELECT id, menu_item_id, item_name, quantity
       FROM enquiry_items
       WHERE enquiry_id = ?
       ORDER BY id ASC`,
      [enquiry.id]
    ),
    query(
      'SELECT id, status, total_amount, advance_amount, balance_amount, event_date FROM bookings WHERE enquiry_id = ? LIMIT 1',
      [enquiry.id]
    )
  ]);

  return {
    enquiry,
    items,
    existingBooking: bookings[0] || null
  };
}

async function updateEnquiryStatusAndNotes(id, { status, notes }) {
  const result = await query(
    'UPDATE enquiries SET status = ?, notes = ? WHERE id = ?',
    [status, notes || null, Number(id)]
  );
  return result.affectedRows > 0;
}

class DuplicateBookingError extends Error {
  constructor(bookingId) {
    super('A booking already exists for this enquiry.');
    this.name = 'DuplicateBookingError';
    this.existingBookingId = bookingId;
  }
}

async function convertEnquiryToBooking(enquiryId, { eventDate, location, guests, totalAmount, advanceAmount }) {
  return withTransaction(async (conn) => {
    const [enqRows] = await conn.execute(
      'SELECT id, customer_id FROM enquiries WHERE id = ? FOR UPDATE',
      [Number(enquiryId)]
    );
    if (enqRows.length === 0) {
      return null;
    }
    const enquiry = enqRows[0];

    const [existingRows] = await conn.execute(
      'SELECT id FROM bookings WHERE enquiry_id = ? LIMIT 1 FOR UPDATE',
      [enquiry.id]
    );
    if (existingRows.length > 0) {
      throw new DuplicateBookingError(existingRows[0].id);
    }

    const cleanTotal = Math.round(Number(totalAmount) * 100) / 100;
    const cleanAdvance = Math.round(Number(advanceAmount) * 100) / 100;
    const balanceAmount = Math.round((cleanTotal - cleanAdvance) * 100) / 100;

    const [bookRes] = await conn.execute(
      `INSERT INTO bookings
        (enquiry_id, customer_id, event_date, location, guests, total_amount, advance_amount, balance_amount, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        enquiry.id,
        enquiry.customer_id,
        eventDate,
        location,
        Number(guests),
        cleanTotal,
        cleanAdvance,
        balanceAmount,
        'confirmed'
      ]
    );

    await conn.execute('UPDATE enquiries SET status = ? WHERE id = ?', ['confirmed', enquiry.id]);

    return {
      bookingId: bookRes.insertId,
      balanceAmount
    };
  });
}

module.exports = {
  createMenuEnquiryTransaction,
  createQuoteEnquiryTransaction,
  getDashboardStats,
  getRecentEnquiries,
  listEnquiries,
  getEnquiryById,
  updateEnquiryStatusAndNotes,
  convertEnquiryToBooking,
  EnquiryValidationError,
  DuplicateBookingError
};
