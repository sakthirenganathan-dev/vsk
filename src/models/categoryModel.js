'use strict';

const { query } = require('../config/db');

async function getActiveCategories() {
  return query(
    'SELECT id, name, slug, sort_order FROM categories WHERE status = ? ORDER BY sort_order ASC, id ASC',
    ['active']
  );
}

module.exports = {
  getActiveCategories
};
