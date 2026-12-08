'use strict';

const { query, withTransaction } = require('../config/db');

async function getSettingsMap() {
  const rows = await query('SELECT `key`, value FROM settings');
  const map = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

async function getSocialLinks() {
  const rows = await query('SELECT youtube, facebook, whatsapp, instagram, google_map FROM social_links LIMIT 1');
  return rows[0] || {};
}

async function updateSettingsAndSocialLinks(settingsPairs, socialObj) {
  return withTransaction(async (conn) => {
    for (const [key, value] of Object.entries(settingsPairs)) {
      await conn.execute(
        'INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
        [key, String(value ?? '')]
      );
    }

    const [existingSocial] = await conn.execute('SELECT id FROM social_links LIMIT 1');
    const waLink = settingsPairs.whatsapp_number ? `https://wa.me/${settingsPairs.whatsapp_number}` : '';

    if (existingSocial.length > 0) {
      await conn.execute(
        `UPDATE social_links
         SET youtube = ?, facebook = ?, whatsapp = ?, instagram = ?, google_map = ?
         WHERE id = ?`,
        [
          socialObj.youtube || null,
          socialObj.facebook || null,
          waLink || null,
          socialObj.instagram || null,
          socialObj.google_map || null,
          existingSocial[0].id
        ]
      );
    } else {
      await conn.execute(
        `INSERT INTO social_links (youtube, facebook, whatsapp, instagram, google_map)
         VALUES (?, ?, ?, ?, ?)`,
        [
          socialObj.youtube || null,
          socialObj.facebook || null,
          waLink || null,
          socialObj.instagram || null,
          socialObj.google_map || null
        ]
      );
    }
  });
}

module.exports = {
  getSettingsMap,
  getSocialLinks,
  updateSettingsAndSocialLinks
};
