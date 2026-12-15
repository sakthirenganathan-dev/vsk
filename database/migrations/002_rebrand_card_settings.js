'use strict';

require('dotenv').config();
const { withTransaction, pool } = require('../../src/config/db');
const { DEFAULT_SETTINGS } = require('../../src/middleware/settings');

const OLD_DEMO_DEFAULTS = {
  tagline: 'Delicious Food, Memorable Moments',
  whatsapp_number: '919842255511',
  phone: '+91 98422 55511',
  address: '42, Diwan Bahadur Road, RS Puram, Coimbatore, Tamil Nadu 641002'
};

/**
 * Safely apply VKS Catering business-card branding defaults in development/initial setup:
 * - Uses INSERT IGNORE for missing keys (phone_2, phone_3, etc.)
 * - Replaces ONLY exact prior placeholder values so real owner-edited values are never overwritten.
 */
async function runRebrandMigration() {
  await withTransaction(async (conn) => {
    const keysToEnsure = [
      'site_title',
      'tagline',
      'whatsapp_number',
      'phone',
      'phone_2',
      'phone_3',
      'email',
      'address',
      'hours',
      'map_embed',
      'gst_note'
    ];

    for (const key of keysToEnsure) {
      await conn.execute(
        'INSERT IGNORE INTO settings (`key`, value) VALUES (?, ?)',
        [key, DEFAULT_SETTINGS[key] || '']
      );
    }

    for (const [key, oldVal] of Object.entries(OLD_DEMO_DEFAULTS)) {
      await conn.execute(
        'UPDATE settings SET value = ? WHERE `key` = ? AND value = ?',
        [DEFAULT_SETTINGS[key], key, oldVal]
      );
    }

    await conn.execute(
      "UPDATE settings SET value = ? WHERE `key` = 'map_embed' AND value LIKE '%R.S.%20Puram%'",
      [DEFAULT_SETTINGS.map_embed]
    );

    await conn.execute(
      "UPDATE social_links SET whatsapp = ? WHERE whatsapp = 'https://wa.me/919842255511'",
      [`https://wa.me/${DEFAULT_SETTINGS.whatsapp_number}`]
    );

    await conn.execute(
      "UPDATE social_links SET google_map = 'https://maps.google.com/?q=Ondipudur,Coimbatore,Tamil+Nadu+641016' WHERE google_map LIKE '%RS+Puram%'"
    );
  });
}

if (require.main === module) {
  runRebrandMigration()
    .then(async () => {
      console.log('Rebrand settings migration completed safely.');
      await pool.end();
    })
    .catch(async (err) => {
      console.error('Rebrand settings migration failed:', err.message);
      try {
        await pool.end();
      } catch (_) {}
      process.exit(1);
    });
}

module.exports = { runRebrandMigration };
