'use strict';

const { query } = require('../config/db');

async function getApprovedReviews(limit = 12) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 12, 50));
  return query(
    `SELECT id, customer_name, rating, review, created_at
     FROM reviews
     WHERE status = ?
     ORDER BY created_at DESC, id DESC
     LIMIT ${safeLimit}`,
    ['approved']
  );
}

async function getApprovedStats() {
  const rows = await query(
    `SELECT COUNT(*) AS totalReviews,
            AVG(rating) AS avgRating
     FROM reviews
     WHERE status = ?`,
    ['approved']
  );
  const row = rows[0] || {};
  const totalReviews = Number(row.totalReviews || 0);
  const avgRating = totalReviews > 0 ? Number(row.avgRating).toFixed(1) : '5.0';
  return { totalReviews, avgRating };
}

async function createPendingReview({ customerName, rating, review }) {
  const result = await query(
    'INSERT INTO reviews (customer_name, rating, review, status) VALUES (?, ?, ?, ?)',
    [customerName, rating, review, 'pending']
  );
  return result.insertId;
}

async function getPendingCount() {
  const rows = await query('SELECT COUNT(*) AS cnt FROM reviews WHERE status = ?', ['pending']);
  return Number((rows[0] && rows[0].cnt) || 0);
}

async function getReviewCountsByStatus() {
  const rows = await query(
    `SELECT
       SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
       SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
       SUM(CASE WHEN status = 'hidden' THEN 1 ELSE 0 END) AS hidden
     FROM reviews`
  );
  const r = rows[0] || {};
  return {
    pending: Number(r.pending || 0),
    approved: Number(r.approved || 0),
    hidden: Number(r.hidden || 0)
  };
}

async function listReviewsByStatus(status = 'pending') {
  return query(
    `SELECT id, customer_name, rating, review, status, created_at
     FROM reviews
     WHERE status = ?
     ORDER BY created_at DESC, id DESC`,
    [status]
  );
}

async function updateReviewStatus(id, status) {
  const res = await query('UPDATE reviews SET status = ? WHERE id = ?', [status, Number(id)]);
  return res.affectedRows > 0;
}

async function deleteReview(id) {
  const res = await query('DELETE FROM reviews WHERE id = ?', [Number(id)]);
  return res.affectedRows > 0;
}

module.exports = {
  getApprovedReviews,
  getApprovedStats,
  createPendingReview,
  getPendingCount,
  getReviewCountsByStatus,
  listReviewsByStatus,
  updateReviewStatus,
  deleteReview
};
