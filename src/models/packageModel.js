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

module.exports = {
  getActivePackages
};
