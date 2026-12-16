'use strict';

const { query } = require('../config/db');

async function getActiveGalleryImages() {
  return query(
    `SELECT id, image, caption, caption_ta, category, sort_order
     FROM gallery_images
     WHERE status = ?
     ORDER BY sort_order ASC, id ASC`,
    ['active']
  );
}

async function listAdminGalleryImages() {
  return query(
    `SELECT id, image, caption, caption_ta, category, sort_order, status
     FROM gallery_images
     ORDER BY sort_order ASC, id DESC`
  );
}

async function getGalleryImageById(id) {
  const rows = await query(
    'SELECT id, image, caption, caption_ta, category, sort_order, status FROM gallery_images WHERE id = ? LIMIT 1',
    [Number(id)]
  );
  return rows[0] || null;
}

async function createGalleryImage({ image, caption, captionTa = null, category, sortOrder, status }) {
  const cleanCapTa = captionTa && String(captionTa).trim() ? String(captionTa).trim() : null;
  const res = await query(
    'INSERT INTO gallery_images (image, caption, caption_ta, category, sort_order, status) VALUES (?, ?, ?, ?, ?, ?)',
    [image, caption || null, cleanCapTa, category, Number(sortOrder) || 0, status]
  );
  return res.insertId;
}

async function updateGalleryImage(id, { image, caption, captionTa = null, category, sortOrder, status }) {
  const cleanCapTa = captionTa && String(captionTa).trim() ? String(captionTa).trim() : null;
  const res = await query(
    'UPDATE gallery_images SET image = ?, caption = ?, caption_ta = ?, category = ?, sort_order = ?, status = ? WHERE id = ?',
    [image, caption || null, cleanCapTa, category, Number(sortOrder) || 0, status, Number(id)]
  );
  return res.affectedRows > 0;
}

async function deleteGalleryImage(id) {
  const existing = await getGalleryImageById(id);
  if (!existing) return null;
  await query('DELETE FROM gallery_images WHERE id = ?', [Number(id)]);
  return { deleted: true, oldImage: existing.image };
}

module.exports = {
  getActiveGalleryImages,
  listAdminGalleryImages,
  getGalleryImageById,
  createGalleryImage,
  updateGalleryImage,
  deleteGalleryImage
};
