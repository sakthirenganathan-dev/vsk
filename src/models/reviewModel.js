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

async function createPendingReview({ customerName, rating, review }) {
  const result = await query(
    'INSERT INTO reviews (customer_name, rating, review, status) VALUES (?, ?, ?, ?)',
    [customerName, rating, review, 'pending']
  );
  return result.insertId;
}

module.exports = {
  getApprovedReviews,
  createPendingReview
};
