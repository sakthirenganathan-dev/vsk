'use strict';

const { query } = require('../config/db');

async function getActiveFaqs() {
  return query(
    `SELECT id, question, question_ta, answer, answer_ta, sort_order
     FROM faqs
     WHERE status = ?
     ORDER BY sort_order ASC, id ASC`,
    ['active']
  );
}

async function listAdminFaqs() {
  return query(
    `SELECT id, question, question_ta, answer, answer_ta, sort_order, status
     FROM faqs
     ORDER BY sort_order ASC, id ASC`
  );
}

async function getFaqById(id) {
  const rows = await query('SELECT id, question, question_ta, answer, answer_ta, sort_order, status FROM faqs WHERE id = ? LIMIT 1', [Number(id)]);
  return rows[0] || null;
}

async function createFaq({ question, questionTa = null, answer, answerTa = null, sortOrder, status }) {
  const cleanQTa = questionTa && String(questionTa).trim() ? String(questionTa).trim() : null;
  const cleanATa = answerTa && String(answerTa).trim() ? String(answerTa).trim() : null;
  const res = await query(
    'INSERT INTO faqs (question, question_ta, answer, answer_ta, sort_order, status) VALUES (?, ?, ?, ?, ?, ?)',
    [question, cleanQTa, answer, cleanATa, Number(sortOrder) || 0, status]
  );
  return res.insertId;
}

async function updateFaq(id, { question, questionTa = null, answer, answerTa = null, sortOrder, status }) {
  const cleanQTa = questionTa && String(questionTa).trim() ? String(questionTa).trim() : null;
  const cleanATa = answerTa && String(answerTa).trim() ? String(answerTa).trim() : null;
  const res = await query(
    'UPDATE faqs SET question = ?, question_ta = ?, answer = ?, answer_ta = ?, sort_order = ?, status = ? WHERE id = ?',
    [question, cleanQTa, answer, cleanATa, Number(sortOrder) || 0, status, Number(id)]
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
