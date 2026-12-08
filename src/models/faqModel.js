'use strict';

const { query } = require('../config/db');

async function getActiveFaqs() {
  return query(
    `SELECT id, question, answer, sort_order
     FROM faqs
     WHERE status = ?
     ORDER BY sort_order ASC, id ASC`,
    ['active']
  );
}

async function listAdminFaqs() {
  return query(
    `SELECT id, question, answer, sort_order, status
     FROM faqs
     ORDER BY sort_order ASC, id ASC`
  );
}

async function getFaqById(id) {
  const rows = await query('SELECT id, question, answer, sort_order, status FROM faqs WHERE id = ? LIMIT 1', [Number(id)]);
  return rows[0] || null;
}

async function createFaq({ question, answer, sortOrder, status }) {
  const res = await query(
    'INSERT INTO faqs (question, answer, sort_order, status) VALUES (?, ?, ?, ?)',
    [question, answer, Number(sortOrder) || 0, status]
  );
  return res.insertId;
}

async function updateFaq(id, { question, answer, sortOrder, status }) {
  const res = await query(
    'UPDATE faqs SET question = ?, answer = ?, sort_order = ?, status = ? WHERE id = ?',
    [question, answer, Number(sortOrder) || 0, status, Number(id)]
  );
  return res.affectedRows > 0;
}

async function toggleFaqStatus(id) {
  const faq = await getFaqById(id);
  if (!faq) return null;
  const nextStatus = faq.status === 'active' ? 'hidden' : 'active';
  await query('UPDATE faqs SET status = ? WHERE id = ?', [nextStatus, Number(id)]);
  return { id: faq.id, status: nextStatus };
}

async function deleteFaq(id) {
  const res = await query('DELETE FROM faqs WHERE id = ?', [Number(id)]);
  return res.affectedRows > 0;
}

module.exports = {
  getActiveFaqs,
  listAdminFaqs,
  getFaqById,
  createFaq,
  updateFaq,
  toggleFaqStatus,
  deleteFaq
};
