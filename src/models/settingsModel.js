'use strict';

const { query } = require('../config/db');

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

module.exports = {
  getSettingsMap,
  getSocialLinks
};
