'use strict';

const { query } = require('../config/db');

async function getActivePackages(limit = 10) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 10, 50));
  return query(
    `SELECT id, name, description, price_per_head, min_guests, inclusions, image
     FROM packages
     WHERE status = ?
     ORDER BY id ASC
     LIMIT ${safeLimit}`,
    ['active']
  );
}

async function listAdminPackages() {
  return query(
    `SELECT p.id, p.name, p.description, p.price_per_head, p.min_guests, p.inclusions, p.image, p.status,
            (SELECT COUNT(*) FROM enquiries e WHERE e.message LIKE CONCAT('[Package: ', p.name, ']%')) AS ref_count
     FROM packages p
     ORDER BY p.id DESC`
  );
}

async function getPackageById(id) {
  const rows = await query(
    `SELECT p.id, p.name, p.description, p.price_per_head, p.min_guests, p.inclusions, p.image, p.status,
            (SELECT COUNT(*) FROM enquiries e WHERE e.message LIKE CONCAT('[Package: ', p.name, ']%')) AS ref_count
     FROM packages p
     WHERE p.id = ?
     LIMIT 1`,
    [Number(id)]
  );
  return rows[0] || null;
}

async function createPackage({ name, description, pricePerHead, minGuests, inclusions, image, status }) {
  const res = await query(
    `INSERT INTO packages (name, description, price_per_head, min_guests, inclusions, image, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [name, description, Number(pricePerHead), Number(minGuests), inclusions, image, status]
  );
  return res.insertId;
}

async function updatePackage(id, { name, description, pricePerHead, minGuests, inclusions, image, status }) {
  const res = await query(
    `UPDATE packages
     SET name = ?, description = ?, price_per_head = ?, min_guests = ?, inclusions = ?, image = ?, status = ?
     WHERE id = ?`,
    [name, description, Number(pricePerHead), Number(minGuests), inclusions, image, status, Number(id)]
  );
  return res.affectedRows > 0;
}

async function togglePackageStatus(id) {
  const pkg = await getPackageById(id);
  if (!pkg) return null;
  const nextStatus = pkg.status === 'active' ? 'inactive' : 'active';
  await query('UPDATE packages SET status = ? WHERE id = ?', [nextStatus, Number(id)]);
  return { id: pkg.id, name: pkg.name, status: nextStatus };
}

async function deleteUnreferencedPackage(id) {
  const pkg = await getPackageById(id);
  if (!pkg) return null;

  const refCount = Number(pkg.ref_count || 0);
  if (refCount > 0) {
    return { deleted: false, refCount, name: pkg.name };
  }

  await query('DELETE FROM packages WHERE id = ?', [Number(id)]);
  return { deleted: true, refCount: 0, name: pkg.name, oldImage: pkg.image };
}

module.exports = {
  getActivePackages,
  listAdminPackages,
  getPackageById,
  createPackage,
  updatePackage,
  togglePackageStatus,
  deleteUnreferencedPackage
};
