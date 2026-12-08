'use strict';

const { withTransaction } = require('../config/db');

class EnquiryValidationError extends Error {
  constructor(message, fieldErrors = {}) {
    super(message);
    this.name = 'EnquiryValidationError';
    this.statusCode = 400;
    this.fieldErrors = fieldErrors;
  }
}

/**
 * Persist customer (find or create by phone), enquiry, and enquiry_items in ONE MySQL transaction.
 * Authoritatively queries active menu_items prices from DB and ignores any client totals.
 *
 * @param {object} payload
 * @param {string} payload.name
 * @param {string} payload.phoneNormalized 10-digit Indian mobile
 * @param {string} payload.eventType
 * @param {string} payload.eventDate YYYY-MM-DD
 * @param {string} payload.location
 * @param {number} payload.guests
 * @param {string} payload.notes
 * @param {Array<{menu_item_id: number, quantity: number}>} payload.items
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
      `SELECT m.id, m.name, m.price
       FROM menu_items m
       INNER JOIN categories c ON c.id = m.category_id
       WHERE m.id IN (${placeholders}) AND m.status = ? AND c.status = ?`,
      [...itemIds, 'active', 'active']
    );

    if (dbItems.length !== itemIds.length) {
      throw new EnquiryValidationError('One or more selected dishes are unavailable or inactive. Please refresh the menu.', {
        items: 'Some selected items are no longer active.'
      });
    }

    const dbMap = new Map(dbItems.map((row) => [Number(row.id), row]));
    let estimatedTotal = 0;
    const snapshotItems = [];

    for (const id of itemIds) {
      const dbRow = dbMap.get(id);
      const quantity = qtyById.get(id);
      const unitPrice = Number(dbRow.price);
      estimatedTotal += unitPrice * quantity;
      snapshotItems.push({
        menuItemId: id,
        itemName: dbRow.name,
        quantity,
        unitPrice
      });
    }

    estimatedTotal = Math.round(estimatedTotal * 100) / 100;

    // Find or create customer by normalized phone
    const [existingCustomers] = await conn.execute(
      'SELECT id, name FROM customers WHERE phone = ? ORDER BY id ASC LIMIT 1',
      [payload.phoneNormalized]
    );

    let customerId;
    if (existingCustomers.length > 0) {
      customerId = existingCustomers[0].id;
    } else {
      const [custResult] = await conn.execute(
        'INSERT INTO customers (name, phone) VALUES (?, ?)',
        [payload.name, payload.phoneNormalized]
      );
      customerId = custResult.insertId;
    }

    const [enqResult] = await conn.execute(
      `INSERT INTO enquiries
        (customer_id, event_type, event_date, location, guests, message, estimated_total, status, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        customerId,
        payload.eventType,
        payload.eventDate,
        payload.location,
        payload.guests,
        payload.notes || null,
        estimatedTotal,
        'new',
        'menu'
      ]
    );

    const enquiryId = enqResult.insertId;

    for (const snap of snapshotItems) {
      await conn.execute(
        `INSERT INTO enquiry_items
          (enquiry_id, menu_item_id, item_name, quantity, unit_price)
         VALUES (?, ?, ?, ?, ?)`,
        [enquiryId, snap.menuItemId, snap.itemName, snap.quantity, snap.unitPrice]
      );
    }

    return {
      enquiryId,
      customerId,
      estimatedTotal,
      snapshotItems
    };
  });
}

/**
 * Persist customer (find or create by phone) and quote/package enquiry in ONE MySQL transaction.
 * Authoritatively queries active package from DB when packageId is supplied.
 */
async function createQuoteEnquiryTransaction(payload) {
  return withTransaction(async (conn) => {
    let packageDetails = null;
    let estimatedTotal = 0;

    if (payload.packageId) {
      const [pkgRows] = await conn.execute(
        'SELECT id, name, price_per_head, min_guests FROM packages WHERE id = ? AND status = ? LIMIT 1',
        [payload.packageId, 'active']
      );
      if (pkgRows.length === 0) {
        throw new EnquiryValidationError('Selected package is unavailable or inactive.', {
          package_id: 'Please choose an active catering package.'
        });
      }
      packageDetails = pkgRows[0];
      estimatedTotal = Math.round(Number(packageDetails.price_per_head) * payload.guests * 100) / 100;
    }

    const [existingCustomers] = await conn.execute(
      'SELECT id, email FROM customers WHERE phone = ? ORDER BY id ASC LIMIT 1',
      [payload.phoneNormalized]
    );

    let customerId;
    if (existingCustomers.length > 0) {
      customerId = existingCustomers[0].id;
      if (payload.email && !existingCustomers[0].email) {
        await conn.execute('UPDATE customers SET email = ? WHERE id = ?', [payload.email, customerId]);
      }
    } else {
      const [custResult] = await conn.execute(
        'INSERT INTO customers (name, phone, email) VALUES (?, ?, ?)',
        [payload.name, payload.phoneNormalized, payload.email || null]
      );
      customerId = custResult.insertId;
    }

    const storedMessage = packageDetails
      ? `[Package: ${packageDetails.name}]${payload.notes ? ' ' + payload.notes : ''}`
      : (payload.notes || null);

    const [enqResult] = await conn.execute(
      `INSERT INTO enquiries
        (customer_id, event_type, event_date, location, guests, message, estimated_total, status, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        customerId,
        payload.eventType,
        payload.eventDate,
        payload.location,
        payload.guests,
        storedMessage,
        estimatedTotal,
        'new',
        payload.source || 'quote'
      ]
    );

    return {
      enquiryId: enqResult.insertId,
      customerId,
      estimatedTotal,
      packageDetails
    };
  });
}

module.exports = {
  createMenuEnquiryTransaction,
  createQuoteEnquiryTransaction,
  EnquiryValidationError
};
