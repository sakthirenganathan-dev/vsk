'use strict';

const { invalidCsrfTokenError } = require('./csrf');
const { config } = require('../config/env');
const { DEFAULT_SETTINGS } = require('./settings');

const DB_OUTAGE_CODES = new Set([
  'ECONNREFUSED',
  'PROTOCOL_CONNECTION_LOST',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'ER_CON_COUNT_ERROR',
  'ER_ACCESS_DENIED_ERROR'
]);

function escapeHtmlBasic(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildStandaloneErrorHtml(statusCode, heading, message) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Error ${Number(statusCode) || 500} — VKS Catering</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #FAF8F4; color: #1F2A20; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 24px; }
    .card { max-width: 540px; width: 100%; background: #fff; border: 1px solid #E4DDD4; border-radius: 12px; padding: 36px 28px; text-align: center; box-shadow: 0 8px 28px rgba(31,42,32,0.08); }
    .logo { height: 76px; width: auto; margin: 0 auto 14px; display: block; }
    .code { font-size: 2.5rem; font-weight: 700; color: #2D4430; margin-bottom: 8px; }
    h1 { font-size: 1.35rem; color: #2D4430; margin: 0 0 12px; }
    p { color: #505B51; line-height: 1.5; margin: 0 0 24px; }
    a { display: inline-block; background: #C8320A; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; }
  </style>
</head>
<body>
  <main class="card">
    <img src="/images/logo-full.webp" alt="VKS Catering logo" width="262" height="173" class="logo">
    <div class="code">${Number(statusCode) || 500}</div>
    <h1>${escapeHtmlBasic(heading)}</h1>
    <p>${escapeHtmlBasic(message)}</p>
    <a href="/">Return Home</a>
  </main>
</body>
</html>`;
}

function ensureSafeLocals(req, res) {
  if (!res.locals.siteSettings) {
    res.locals.siteSettings = { ...DEFAULT_SETTINGS };
  }
  if (!res.locals.socialLinks) {
    res.locals.socialLinks = {};
  }
  if (!res.locals.whatsappUrl) {
    const waNum = res.locals.siteSettings.whatsapp_number || DEFAULT_SETTINGS.whatsapp_number;
    res.locals.whatsappUrl = `https://wa.me/${waNum}?text=${encodeURIComponent('Hello VKS Catering, I would like to enquire about catering.')}`;
  }
  if (!res.locals.baseUrl) {
    res.locals.baseUrl = config.baseUrl;
  }
  if (!res.locals.currentPath) {
    res.locals.currentPath = req.path || '/';
  }
  if (!res.locals.currentYear) {
    res.locals.currentYear = new Date().getFullYear();
  }
  if (typeof res.locals.csrfToken === 'undefined') {
    res.locals.csrfToken = '';
  }
}

function notFoundHandler(req, res, _next) {
  ensureSafeLocals(req, res);
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(404).json({ ok: false, message: 'Resource not found' });
  }
  return res.status(404).render('public/404', {
    pageTitle: 'Page Not Found — VKS Catering',
    metaDescription: 'The requested page could not be found on VKS Catering.'
  });
}

function errorHandler(err, req, res, _next) {
  if (res.headersSent) return;

  const isCsrf = err === invalidCsrfTokenError || (err && err.code === 'EBADCSRFTOKEN');
  const isDbOutage = Boolean(err && (DB_OUTAGE_CODES.has(err.code) || err.fatal === true));

  let statusCode = 500;
  if (isCsrf) {
    statusCode = 403;
  } else if (isDbOutage) {
    statusCode = 503;
  } else if (err && (err.status || err.statusCode)) {
    statusCode = err.status || err.statusCode;
  }

  if (statusCode >= 500) {
    console.error('[Server Error]', err && err.message ? err.message : err);
  }

  let safeMessage;
  if (isCsrf) {
    safeMessage = 'Your security session expired. Please refresh the page and try again.';
  } else if (isDbOutage) {
    safeMessage = 'Our database service is temporarily unavailable. Please try again shortly or message us directly on WhatsApp.';
  } else if (statusCode >= 500) {
    safeMessage = (!config.isProd && err && err.message && !err.sql && !err.sqlMessage)
      ? err.message
      : 'Something went wrong. Please try again later.';
  } else {
    safeMessage = (err && err.message && !err.sql && !err.sqlMessage)
      ? err.message
      : 'Request could not be processed.';
  }

  const wantsJson =
    req.originalUrl.startsWith('/api/') ||
    String(req.headers.accept || '').includes('application/json');

  if (wantsJson) {
    return res.status(statusCode).json({ ok: false, message: safeMessage });
  }

  const heading = isCsrf
    ? 'Session Expired'
    : (statusCode === 503
      ? 'Service Temporarily Unavailable'
      : (statusCode === 404 ? 'Page Not Found' : 'Something Went Wrong'));

  ensureSafeLocals(req, res);

  return res.status(statusCode).render(
    'public/error',
    {
      pageTitle: `Error ${statusCode} — VKS Catering`,
      metaDescription: 'An error occurred while processing your request.',
      statusCode,
      heading,
      message: safeMessage
    },
    (renderErr, html) => {
      if (renderErr) {
        console.error('[Error View Fallback]', renderErr && renderErr.message ? renderErr.message : renderErr);
        return res.status(statusCode).type('html').send(buildStandaloneErrorHtml(statusCode, heading, safeMessage));
      }
      return res.send(html);
    }
  );
}

module.exports = { notFoundHandler, errorHandler };
