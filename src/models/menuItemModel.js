'use strict';

const { query } = require('../config/db');

async function getFeaturedMenuItems(limit = 6) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 6, 24));
  return query(
    `SELECT m.id, m.category_id, c.name AS category_name, c.slug AS category_slug,
            m.name, m.description, m.price, m.image, m.is_veg, m.meal_type
     FROM menu_items m
     INNER JOIN categories c ON c.id = m.category_id
     WHERE m.status = ? AND c.status = ?
     ORDER BY m.sort_order ASC, m.id ASC
     LIMIT ${safeLimit}`,
    ['active', 'active']
  );
}

async function getActiveMenuItems() {
  return query(
    `SELECT m.id, m.category_id, c.name AS category_name, c.slug AS category_slug,
            m.name, m.description, m.price, m.image, m.is_veg, m.meal_type, m.sort_order
     FROM menu_items m
     INNER JOIN categories c ON c.id = m.category_id
     WHERE m.status = ? AND c.status = ?
     ORDER BY c.sort_order ASC, m.sort_order ASC, m.id ASC`,
    ['active', 'active']
  );
}

module.exports = {
  getFeaturedMenuItems,
  getActiveMenuItems
};
