'use strict';

const { query } = require('../config/db');

async function getActivePackages(limit = 10) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 10, 50));
  return query(
    `SELECT id, name, name_ta, description, description_ta, min_guests, inclusions, inclusions_ta, image
     FROM packages
     WHERE status = ?
     ORDER BY id ASC
     LIMIT ${safeLimit}`,
    ['active']
  );
}

async function listAdminPackages({ tamil = 'all' } = {}) {
  const whereSql = tamil === 'missing'
    ? 'WHERE (p.name_ta IS NULL OR TRIM(p.name_ta) = \'\' OR p.description_ta IS NULL OR TRIM(p.description_ta) = \'\' OR p.inclusions_ta IS NULL OR TRIM(p.inclusions_ta) = \'\')'
    : '';
  return query(
    `SELECT p.id, p.name, p.name_ta, p.description, p.description_ta, p.min_guests, p.inclusions, p.inclusions_ta, p.image, p.status,
            (SELECT COUNT(*) FROM enquiries e WHERE e.package_id = p.id) AS ref_count
     FROM packages p
     ${whereSql}
     ORDER BY p.id DESC`
  );
}

async function getPackageById(id) {
  const rows = await query(
    `SELECT p.id, p.name, p.name_ta, p.description, p.description_ta, p.min_guests, p.inclusions, p.inclusions_ta, p.image, p.status,
            (SELECT COUNT(*) FROM enquiries e WHERE e.package_id = p.id) AS ref_count
     FROM packages p
     WHERE p.id = ?
     LIMIT 1`,
    [Number(id)]
  );
  return rows[0] || null;
}

async function createPackage({
  name,
  nameTa = null,
  description,
  descriptionTa = null,
  minGuests,
  inclusions,
  inclusionsTa = null,
  image,
  status
}) {
  const cleanNameTa = nameTa && String(nameTa).trim() ? String(nameTa).trim() : null;
  const cleanDescTa = descriptionTa && String(descriptionTa).trim() ? String(descriptionTa).trim() : null;
  const cleanIncTa = inclusionsTa && String(inclusionsTa).trim() ? String(inclusionsTa).trim() : null;
  const res = await query(
    `INSERT INTO packages (name, name_ta, description, description_ta, price_per_head, min_guests, inclusions, inclusions_ta, image, status)
     VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
    [name, cleanNameTa, description, cleanDescTa, Number(minGuests), inclusions, cleanIncTa, image, status]
  );
  return res.insertId;
}

async function updatePackage(id, {
  name,
  nameTa = null,
  description,
  descriptionTa = null,
  minGuests,
  inclusions,
  inclusionsTa = null,
  image,
  status
}) {
  const cleanNameTa = nameTa && String(nameTa).trim() ? String(nameTa).trim() : null;
  const cleanDescTa = descriptionTa && String(descriptionTa).trim() ? String(descriptionTa).trim() : null;
  const cleanIncTa = inclusionsTa && String(inclusionsTa).trim() ? String(inclusionsTa).trim() : null;
  const res = await query(
    `UPDATE packages
     SET name = ?, name_ta = ?, description = ?, description_ta = ?, min_guests = ?, inclusions = ?, inclusions_ta = ?, image = ?, status = ?
     WHERE id = ?`,
    [name, cleanNameTa, description, cleanDescTa, Number(minGuests), inclusions, cleanIncTa, image, status, Number(id)]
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
