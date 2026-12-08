'use strict';

const { query } = require('../config/db');

async function getActiveCategories() {
  return query(
    'SELECT id, name, slug, sort_order FROM categories WHERE status = ? ORDER BY sort_order ASC, id ASC',
    ['active']
  );
}

async function getAllCategoriesWithCounts() {
  return query(
    `SELECT c.id, c.name, c.slug, c.sort_order, c.status,
            COUNT(m.id) AS total_items,
            SUM(CASE WHEN m.status = 'active' THEN 1 ELSE 0 END) AS active_items
     FROM categories c
     LEFT JOIN menu_items m ON m.category_id = c.id
     GROUP BY c.id
     ORDER BY c.sort_order ASC, c.id ASC`
  );
}

async function getCategoryById(id) {
  const rows = await query('SELECT id, name, slug, sort_order, status FROM categories WHERE id = ? LIMIT 1', [Number(id)]);
  return rows[0] || null;
}

function slugify(name) {
  const base = String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'category';
}

async function generateUniqueSlug(name, excludeId = null) {
  const baseSlug = slugify(name);
  let candidate = baseSlug;
  let suffix = 2;

  while (true) {
    const rows = excludeId
      ? await query('SELECT id FROM categories WHERE slug = ? AND id != ? LIMIT 1', [candidate, Number(excludeId)])
      : await query('SELECT id FROM categories WHERE slug = ? LIMIT 1', [candidate]);
    if (rows.length === 0) return candidate;
    candidate = `${baseSlug}-${suffix}`;
    suffix += 1;
  }
}

async function createCategory({ name, sortOrder, status }) {
  const slug = await generateUniqueSlug(name);
  const res = await query(
    'INSERT INTO categories (name, slug, sort_order, status) VALUES (?, ?, ?, ?)',
    [name, slug, Number(sortOrder) || 0, status]
  );
  return { id: res.insertId, slug };
}

async function updateCategory(id, { name, sortOrder, status }) {
  const slug = await generateUniqueSlug(name, id);
  const res = await query(
    'UPDATE categories SET name = ?, slug = ?, sort_order = ?, status = ? WHERE id = ?',
    [name, slug, Number(sortOrder) || 0, status, Number(id)]
  );
  return { updated: res.affectedRows > 0, slug };
}

async function deleteCategoryIfEmpty(id) {
  const countRows = await query('SELECT COUNT(*) AS cnt FROM menu_items WHERE category_id = ?', [Number(id)]);
  const itemCount = Number((countRows[0] && countRows[0].cnt) || 0);
  if (itemCount > 0) {
    return { deleted: false, itemCount };
  }
  const res = await query('DELETE FROM categories WHERE id = ?', [Number(id)]);
  return { deleted: res.affectedRows > 0, itemCount: 0 };
}

module.exports = {
  getActiveCategories,
  getAllCategoriesWithCounts,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategoryIfEmpty
};
