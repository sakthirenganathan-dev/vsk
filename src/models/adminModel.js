'use strict';

const { query } = require('../config/db');

async function findByEmail(email) {
  const rows = await query(
    'SELECT id, name, email, password_hash, role, last_login_at, created_at FROM admins WHERE email = ? LIMIT 1',
    [String(email || '').trim().toLowerCase()]
  );
  return rows[0] || null;
}

async function findById(id) {
  const rows = await query(
    'SELECT id, name, email, password_hash, role, last_login_at, created_at FROM admins WHERE id = ? LIMIT 1',
    [Number(id)]
  );
  return rows[0] || null;
}

async function updateLastLogin(id) {
  await query('UPDATE admins SET last_login_at = NOW() WHERE id = ?', [Number(id)]);
}

async function updatePasswordHash(id, passwordHash) {
  const res = await query('UPDATE admins SET password_hash = ? WHERE id = ?', [passwordHash, Number(id)]);
  return res.affectedRows > 0;
}

/**
 * Delete all OTHER session rows belonging to the given admin ID so password change
 * immediately logs out other browsers/devices.
 */
async function deleteOtherAdminSessions(adminId, keepSessionId) {
  const res = await query(
    `DELETE FROM sessions
     WHERE session_id <> ?
       AND JSON_VALID(data)
       AND CAST(JSON_UNQUOTE(JSON_EXTRACT(data, '$.admin.id')) AS UNSIGNED) = ?`,
    [String(keepSessionId || ''), Number(adminId)]
  );
  return res.affectedRows;
}

module.exports = {
  findByEmail,
  findById,
  updateLastLogin,
  updatePasswordHash,
  deleteOtherAdminSessions
};
