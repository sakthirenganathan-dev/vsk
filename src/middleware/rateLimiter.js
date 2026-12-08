'use strict';

const rateLimit = require('express-rate-limit');
const { sanitizeAdminNextUrl } = require('./auth');

function setRetryAfterHeader(req, res, windowMs) {
  let retryAfterSec = Math.max(1, Math.ceil(windowMs / 1000));
  if (req.rateLimit && req.rateLimit.resetTime) {
    const diffMs = new Date(req.rateLimit.resetTime).getTime() - Date.now();
    retryAfterSec = Math.max(1, Math.ceil(diffMs / 1000));
  }
  res.setHeader('Retry-After', String(retryAfterSec));
}

const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    setRetryAfterHeader(req, res, 15 * 60 * 1000);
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
    setRetryAfterHeader(req, res, 15 * 60 * 1000);
    if (typeof res.locals.csrfToken === 'undefined') {
      res.locals.csrfToken = typeof req.csrfToken === 'function' ? req.csrfToken() : '';
    }
    if (req.path === '/change-password') {
      return res.status(429).render('admin/change-password', {
        pageTitle: 'Change Password — VKS Catering Admin',
        error: 'Too many failed password attempts. Please try again after 15 minutes.',
        success: null
      });
    }
    return res.status(429).render('admin/login', {
      pageTitle: 'Admin Login — VKS Catering',
      error: 'Too many failed login attempts. Please try again after 15 minutes.',
      email: (req.body && req.body.email) || '',
      nextUrl: sanitizeAdminNextUrl((req.body && req.body.next) || '')
    });
  }
});

const reviewLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    setRetryAfterHeader(req, res, 60 * 60 * 1000);
    return res.status(429).json({
      ok: false,
      message: 'Too many reviews submitted from this network. Please try again in an hour.'
    });
  }
});

module.exports = {
  enquiryLimiter,
  adminLoginLimiter,
  reviewLimiter
};
