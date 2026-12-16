'use strict';

const { body, validationResult } = require('express-validator');
const faqModel = require('../models/faqModel');
const { setFlash } = require('../middleware/flash');

const ALLOWED_STATUSES = ['active', 'hidden'];

async function listFaqs(req, res) {
  const faqs = await faqModel.listAdminFaqs();
  const editId = req.query.edit ? parseInt(req.query.edit, 10) : null;
  const editFaq = editId ? faqs.find((f) => f.id === editId) || null : null;

  res.render('admin/faqs', {
    pageTitle: 'FAQs — VKS Catering Admin',
    faqs,
    editFaq
  });
}

const validateFaq = [
  body('question').trim().isLength({ min: 5, max: 255 }).withMessage('Question must be between 5 and 255 characters.'),
  body('question_ta').optional({ values: 'falsy' }).trim().isLength({ max: 255 }).withMessage('Tamil question cannot exceed 255 characters.'),
  body('answer').trim().isLength({ min: 5, max: 3000 }).withMessage('Answer must be between 5 and 3000 characters.'),
  body('answer_ta').optional({ values: 'falsy' }).trim().isLength({ max: 3000 }).withMessage('Tamil answer cannot exceed 3000 characters.'),
  body('sort_order').optional({ values: 'falsy' }).isInt({ min: 0, max: 9999 }).withMessage('Sort order must be 0–9999.').toInt(),
  body('status').trim().isIn(ALLOWED_STATUSES).withMessage('Invalid FAQ status.')
];

async function createFaq(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    setFlash(req, 'error', errors.array({ onlyFirstError: true })[0].msg);
    return res.redirect('/admin/faqs');
  }

  await faqModel.createFaq({
    question: String(req.body.question).trim(),
    questionTa: req.body.question_ta ? String(req.body.question_ta).trim() : null,
    answer: String(req.body.answer).trim(),
    answerTa: req.body.answer_ta ? String(req.body.answer_ta).trim() : null,
    sortOrder: req.body.sort_order || 0,
    status: String(req.body.status).trim()
  });

  setFlash(req, 'success', 'FAQ added.');
  return res.redirect('/admin/faqs');
}

async function updateFaq(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/faqs');

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    setFlash(req, 'error', errors.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/admin/faqs?edit=${id}`);
  }

  const ok = await faqModel.updateFaq(id, {
    question: String(req.body.question).trim(),
    questionTa: req.body.question_ta ? String(req.body.question_ta).trim() : null,
    answer: String(req.body.answer).trim(),
    answerTa: req.body.answer_ta ? String(req.body.answer_ta).trim() : null,
    sortOrder: req.body.sort_order !== undefined && req.body.sort_order !== '' ? Number(req.body.sort_order) : 0,
    status: String(req.body.status).trim()
  });

  setFlash(req, ok ? 'success' : 'error', ok ? 'FAQ updated.' : 'FAQ not found.');
  return res.redirect('/admin/faqs');
}

async function toggleFaq(req, res) {
  const id = parseInt(req.params.id, 10);
  const resToggle = await faqModel.toggleFaqStatus(id);
  setFlash(req, resToggle ? 'success' : 'error', resToggle ? `FAQ marked as ${resToggle.status}.` : 'FAQ not found.');
  return res.redirect('/admin/faqs');
}

async function deleteFaq(req, res) {
  const id = parseInt(req.params.id, 10);
  const ok = await faqModel.deleteFaq(id);
  setFlash(req, ok ? 'success' : 'error', ok ? 'FAQ deleted.' : 'FAQ not found.');
  return res.redirect('/admin/faqs');
}

module.exports = {
  listFaqs,
  validateFaq,
  createFaq,
  updateFaq,
  toggleFaq,
  deleteFaq
};
