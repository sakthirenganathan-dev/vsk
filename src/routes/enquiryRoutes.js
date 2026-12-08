'use strict';

const express = require('express');
const { enquiryLimiter, reviewLimiter } = require('../middleware/rateLimiter');
const {
  validateMenuEnquiry,
  createEnquiry,
  validateQuoteEnquiry,
  createQuoteEnquiry
} = require('../controllers/enquiryController');
const { validatePublicReview, submitPublicReview } = require('../controllers/reviewController');

const router = express.Router();

router.post('/enquiries', enquiryLimiter, validateMenuEnquiry, createEnquiry);
router.post('/quotes', enquiryLimiter, validateQuoteEnquiry, createQuoteEnquiry);
router.post('/reviews', reviewLimiter, validatePublicReview, submitPublicReview);

module.exports = router;
