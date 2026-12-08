'use strict';

const { body, validationResult } = require('express-validator');
const reviewModel = require('../models/reviewModel');

const validatePublicReview = [
  body('customer_name')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Please enter your name (2 to 100 characters).'),
  body('rating')
    .isInt({ min: 1, max: 5 })
    .withMessage('Please choose a rating between 1 and 5 stars.')
    .toInt(),
  body('review')
    .trim()
    .isLength({ min: 10, max: 1000 })
    .withMessage('Please write at least 10 characters about your experience (max 1000).')
];

async function submitPublicReview(req, res) {
  const hpVal = req.body && typeof req.body.company_website === 'string' ? req.body.company_website.trim() : '';
  if (hpVal.length > 0) {
    return res.status(400).json({
      ok: false,
      message: 'Unable to submit review. Please try again.'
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
      message: Object.values(fieldErrors)[0] || 'Please check the review fields.',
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
    message: 'Thank you! Your review has been submitted and will appear after moderation approval.'
  });
}

module.exports = {
  validatePublicReview,
  submitPublicReview
};
