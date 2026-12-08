'use strict';

const bcrypt = require('bcrypt');
const { config, validateConfig } = require('../src/config/env');
const { query, pool } = require('../src/config/db');

/**
 * Seed the initial admin user from ADMIN_EMAIL and ADMIN_PASSWORD in .env
 * only when the admins table currently has zero rows.
 */
async function ensureSeedAdmin() {
  const rows = await query('SELECT COUNT(*) AS count FROM admins');
  if (rows[0].count > 0) {
    return { created: false, reason: 'Admin already exists' };
  }

  const { name, email, password } = config.adminSeed;
  if (!email || !password) {
    return { created: false, reason: 'ADMIN_EMAIL or ADMIN_PASSWORD not set in .env' };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await query(
    'INSERT INTO admins (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
    [name || 'VKS Owner', email.trim().toLowerCase(), passwordHash, 'superadmin']
  );

  return { created: true, email: email.trim().toLowerCase() };
}

if (require.main === module) {
  (async () => {
    try {
      validateConfig();
      const res = await ensureSeedAdmin();
      console.log('Admin seed result:', res);
    } catch (err) {
      console.error('Admin seed failed:', err.message);
      process.exitCode = 1;
    } finally {
      await pool.end();
    }
  })();
}

module.exports = { ensureSeedAdmin };
