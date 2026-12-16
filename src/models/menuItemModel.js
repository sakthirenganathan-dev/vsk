'use strict';

const { query } = require('../config/db');

async function getFeaturedMenuItems(limit = 6) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 6, 24));
  return query(
    `SELECT m.id, m.category_id, c.name AS category_name, c.name_ta AS category_name_ta, c.slug AS category_slug,
            m.name, m.name_ta, m.description, m.description_ta, m.image, m.is_veg, m.meal_type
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
    `SELECT m.id, m.category_id, c.name AS category_name, c.name_ta AS category_name_ta, c.slug AS category_slug,
            m.name, m.name_ta, m.description, m.description_ta, m.image, m.is_veg, m.meal_type, m.sort_order
     FROM menu_items m
     INNER JOIN categories c ON c.id = m.category_id
     WHERE m.status = ? AND c.status = ?
     ORDER BY c.sort_order ASC, m.sort_order ASC, m.id ASC`,
    ['active', 'active']
  );
}

async function listAdminMenuItems({
  page = 1,
  limit = 20,
  q = '',
  categoryId = 'all',
  diet = 'all',
  status = 'all',
  tamil = 'all'
}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
  const offset = (safePage - 1) * safeLimit;

  const where = [];
  const params = [];

  if (status && status !== 'all') {
    where.push('m.status = ?');
    params.push(status);
  }
  if (categoryId && categoryId !== 'all') {
    where.push('m.category_id = ?');
    params.push(Number(categoryId));
  }
  if (diet === 'veg') {
    where.push('m.is_veg = 1');
  } else if (diet === 'nonveg') {
    where.push('m.is_veg = 0');
  }
  if (tamil === 'missing') {
    where.push('(m.name_ta IS NULL OR TRIM(m.name_ta) = \'\' OR m.description_ta IS NULL OR TRIM(m.description_ta) = \'\')');
  } else if (tamil === 'present') {
    where.push('(m.name_ta IS NOT NULL AND TRIM(m.name_ta) != \'\')');
  }
  if (q && q.trim()) {
    const like = `%${q.trim()}%`;
    where.push('(m.name LIKE ? OR m.name_ta LIKE ? OR m.description LIKE ? OR m.description_ta LIKE ?)');
    params.push(like, like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const countRows = await query(
    `SELECT COUNT(*) AS totalCount
     FROM menu_items m
     INNER JOIN categories c ON c.id = m.category_id
     ${whereSql}`,
    params
  );
  const total = Number((countRows[0] && countRows[0].totalCount) || 0);
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));

  const rows = await query(
    `SELECT m.id, m.category_id, c.name AS category_name, c.status AS category_status,
            m.name, m.name_ta, m.description, m.description_ta, m.image, m.is_veg, m.meal_type, m.status, m.sort_order,
            (SELECT COUNT(*) FROM enquiry_items ei WHERE ei.menu_item_id = m.id) AS enquiry_ref_count
     FROM menu_items m
     INNER JOIN categories c ON c.id = m.category_id
     ${whereSql}
     ORDER BY m.sort_order ASC, m.id DESC
     LIMIT ${safeLimit} OFFSET ${offset}`,
    params
  );

  return {
    rows,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages
  };
}

async function getMenuItemById(id) {
  const rows = await query(
    `SELECT m.id, m.category_id, m.name, m.name_ta, m.description, m.description_ta,
            m.image, m.is_veg, m.meal_type, m.status, m.sort_order,
            (SELECT COUNT(*) FROM enquiry_items ei WHERE ei.menu_item_id = m.id) AS enquiry_ref_count
     FROM menu_items m
     WHERE m.id = ?
     LIMIT 1`,
    [Number(id)]
  );
  return rows[0] || null;
}

async function createMenuItem({
  categoryId,
  name,
  nameTa = null,
  description,
  descriptionTa = null,
  image,
  isVeg,
  mealType,
  status,
  sortOrder
}) {
  const cleanNameTa = nameTa && String(nameTa).trim() ? String(nameTa).trim() : null;
  const cleanDescTa = descriptionTa && String(descriptionTa).trim() ? String(descriptionTa).trim() : null;
  const res = await query(
    `INSERT INTO menu_items
      (category_id, name, name_ta, description, description_ta, price, image, is_veg, meal_type, status, sort_order)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
    [Number(categoryId), name, cleanNameTa, description, cleanDescTa, image, isVeg ? 1 : 0, mealType, status, Number(sortOrder) || 0]
  );
  return res.insertId;
}

async function updateMenuItem(id, {
  categoryId,
  name,
  nameTa = null,
  description,
  descriptionTa = null,
  image,
  isVeg,
  mealType,
  status,
  sortOrder
}) {
  const cleanNameTa = nameTa && String(nameTa).trim() ? String(nameTa).trim() : null;
  const cleanDescTa = descriptionTa && String(descriptionTa).trim() ? String(descriptionTa).trim() : null;
  const res = await query(
    `UPDATE menu_items
     SET category_id = ?, name = ?, name_ta = ?, description = ?, description_ta = ?, image = ?, is_veg = ?, meal_type = ?, status = ?, sort_order = ?
     WHERE id = ?`,
    [Number(categoryId), name, cleanNameTa, description, cleanDescTa, image, isVeg ? 1 : 0, mealType, status, Number(sortOrder) || 0, Number(id)]
  );
  return res.affectedRows > 0;
}

async function toggleMenuItemStatus(id) {
  const item = await getMenuItemById(id);
  if (!item || item.status === 'archived') return null;
  const nextStatus = item.status === 'active' ? 'inactive' : 'active';
  await query('UPDATE menu_items SET status = ? WHERE id = ?', [nextStatus, Number(id)]);
  return { id: item.id, name: item.name, status: nextStatus };
}

async function deleteOrArchiveMenuItem(id) {
  const item = await getMenuItemById(id);
  if (!item) return null;

  const refCount = Number(item.enquiry_ref_count || 0);
  if (refCount > 0) {
    await query('UPDATE menu_items SET status = ? WHERE id = ?', ['archived', Number(id)]);
    return { action: 'archived', refCount, name: item.name, oldImage: null };
  }

  await query('DELETE FROM menu_items WHERE id = ?', [Number(id)]);
  return { action: 'deleted', refCount: 0, name: item.name, oldImage: item.image };
}

async function restoreMenuItem(id) {
  const res = await query('UPDATE menu_items SET status = ? WHERE id = ? AND status = ?', ['active', Number(id), 'archived']);
  return res.affectedRows > 0;
}

module.exports = {
  getFeaturedMenuItems,
  getActiveMenuItems,
  listAdminMenuItems,
  getMenuItemById,
  createMenuItem,
  updateMenuItem,
  toggleMenuItemStatus,
  deleteOrArchiveMenuItem,
  restoreMenuItem
};
