'use strict';

const rateLimit = require('express-rate-limit');

const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    if (req.originalUrl.startsWith('/api/') || req.accepts('json') === 'json') {
      return res.status(429).json({
        ok: false,
        message: 'Too many enquiries submitted from this network. Please wait a few minutes or message us directly on WhatsApp.'
      });
    }
    return res.status(429).render('public/error', {
      pageTitle: 'Too Many Requests',
      metaDescription: 'Please wait a few minutes before submitting another enquiry.',
      statusCode: 429,
      heading: 'Please Slow Down',
      message: 'Too many enquiries were submitted in a short period. Please try again in a few minutes.'
    });
  }
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return res.status(429).render('admin/login', {
      pageTitle: 'Admin Login — VKS Catering',
      error: 'Too many failed login attempts. Please try again after 15 minutes.',
      email: (req.body && req.body.email) || '',
      nextUrl: (req.body && req.body.next) || ''
    });
  }
});

const reviewLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many reviews submitted. Please try again later.'
});

module.exports = {
  enquiryLimiter,
  adminLoginLimiter,
  reviewLimiter
};
