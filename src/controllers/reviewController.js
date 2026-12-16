'use strict';

const { body, validationResult } = require('express-validator');
const reviewModel = require('../models/reviewModel');
const { translate } = require('../utils/i18n');
const { DEFAULT_LANG } = require('../config/i18n');

const validatePublicReview = [
  body('customer_name')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.reviewNameLength')),
  body('rating')
    .isInt({ min: 1, max: 5 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.ratingRange'))
    .toInt(),
  body('review')
    .trim()
    .isLength({ min: 10, max: 1000 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.reviewLength'))
];

async function submitPublicReview(req, res) {
  const langCode = req.lang || DEFAULT_LANG;
  const hpVal = req.body && typeof req.body.company_website === 'string' ? req.body.company_website.trim() : '';
  if (hpVal.length > 0) {
    return res.status(400).json({
      ok: false,
      message: translate(langCode, 'forms.errors.reviewHoneypot')
    });
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const fieldErrors = {};
    for (const err of errors.array({ onlyFirstError: true })) {
      if (!fieldErrors[err.path]) fieldErrors[err.path] = err.msg;
    }
    return res.status(400).json({
      ok: false,
      message: Object.values(fieldErrors)[0] || translate(langCode, 'forms.errors.checkReviewFields'),
      fieldErrors
    });
  }

  await reviewModel.createPendingReview({
    customerName: String(req.body.customer_name).trim(),
    rating: Number(req.body.rating),
    review: String(req.body.review).trim()
  });

  return res.status(201).json({
    ok: true,
    message: translate(langCode, 'forms.errors.reviewSuccess')
  });
}

module.exports = {
  validatePublicReview,
  submitPublicReview
};
