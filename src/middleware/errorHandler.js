'use strict';

const { invalidCsrfTokenError } = require('./csrf');
const { config } = require('../config/env');

function notFoundHandler(req, res, _next) {
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(404).json({ ok: false, message: 'Resource not found' });
  }
  return res.status(404).render('public/404', {
    pageTitle: 'Page Not Found — VKS Catering',
    metaDescription: 'The requested page could not be found on VKS Catering.'
  });
}

function errorHandler(err, req, res, _next) {
  const isCsrf = err === invalidCsrfTokenError || err.code === 'EBADCSRFTOKEN';
  const statusCode = isCsrf ? 403 : (err.status || err.statusCode || 500);

  if (statusCode >= 500) {
    console.error('[Server Error]', err);
  }

  const safeMessage = isCsrf
    ? 'Your security session expired. Please refresh the page and try again.'
    : (statusCode < 500 || !config.isProd ? err.message : 'Something went wrong. Please try again later.');

  if (req.originalUrl.startsWith('/api/') || req.headers.accept === 'application/json') {
    return res.status(statusCode).json({ ok: false, message: safeMessage });
  }

  return res.status(statusCode).render('public/error', {
    pageTitle: `Error ${statusCode} — VKS Catering`,
    metaDescription: 'An error occurred while processing your request.',
    statusCode,
    heading: isCsrf ? 'Session Expired' : (statusCode === 404 ? 'Page Not Found' : 'Something Went Wrong'),
    message: safeMessage
  });
}

module.exports = { notFoundHandler, errorHandler };
