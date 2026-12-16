'use strict';

const { invalidCsrfTokenError } = require('./csrf');
const { config } = require('../config/env');
const { DEFAULT_SETTINGS } = require('./settings');
const { DEFAULT_LANG, LANGUAGES, LANGUAGE_LIST } = require('../config/i18n');
const {
  translate,
  pickClientTranslations,
  safeJsonScript,
  formatDateForLocale,
  localizeUrl,
  detectLangFromPath,
  localized
} = require('../utils/i18n');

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

function buildStandaloneErrorHtml(statusCode, heading, message, langCode = DEFAULT_LANG) {
  const code = LANGUAGES[langCode] ? langCode : DEFAULT_LANG;
  const homeHref = localizeUrl(code, '/');
  const titleText = translate(code, 'seo.error.title', { statusCode: Number(statusCode) || 500, siteTitle: DEFAULT_SETTINGS.site_title });
  const logoAlt = translate(code, 'brand.logoAlt');
  const returnHomeLabel = translate(code, 'cta.returnHome');
  return `<!DOCTYPE html>
<html lang="${code}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtmlBasic(titleText)}</title>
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
    <img src="/images/logo-full.webp" alt="${escapeHtmlBasic(logoAlt)}" width="262" height="173" class="logo">
    <div class="code">${Number(statusCode) || 500}</div>
    <h1>${escapeHtmlBasic(heading)}</h1>
    <p>${escapeHtmlBasic(message)}</p>
    <a href="${escapeHtmlBasic(homeHref)}">${escapeHtmlBasic(returnHomeLabel)}</a>
  </main>
</body>
</html>`;
}

function ensureSafeLocals(req, res) {
  const detected = detectLangFromPath(req.path || req.originalUrl || '/');
  const langCode = res.locals.lang && LANGUAGES[res.locals.lang]
    ? res.locals.lang
    : (req.lang && LANGUAGES[req.lang] ? req.lang : detected.lang);
  const meta = LANGUAGES[langCode] || LANGUAGES[DEFAULT_LANG];

  if (!res.locals.lang) res.locals.lang = meta.code;
  if (!res.locals.dir) res.locals.dir = meta.dir;
  if (!res.locals.langMeta) res.locals.langMeta = meta;
  if (!res.locals.languages) res.locals.languages = LANGUAGE_LIST;
  if (!res.locals.intlLocale) res.locals.intlLocale = meta.intlLocale;
  if (!res.locals.ogLocale) res.locals.ogLocale = meta.ogLocale;
  if (!res.locals.alternateOgLocales) {
    res.locals.alternateOgLocales = LANGUAGE_LIST.filter((l) => l.code !== meta.code).map((l) => l.ogLocale);
  }
  if (typeof res.locals.t !== 'function') {
    res.locals.t = (key, vars) => translate(meta.code, key, vars);
  }
  if (typeof res.locals.localized !== 'function') {
    res.locals.localized = (row, field) => localized(row, field, meta.code);
  }
  if (typeof res.locals.formatDate !== 'function') {
    res.locals.formatDate = (dateInput, opts) => formatDateForLocale(meta.code, dateInput, opts);
  }
  if (typeof res.locals.url !== 'function') {
    res.locals.url = (targetPath) => localizeUrl(meta.code, targetPath);
  }
  if (typeof res.locals.switchLangUrl !== 'function') {
    res.locals.switchLangUrl = (targetLang) => localizeUrl(targetLang, detected.strippedPath || '/');
  }
  if (typeof res.locals.langUrl !== 'function') {
    res.locals.langUrl = (targetLang, targetPath = detected.strippedPath) => localizeUrl(targetLang, targetPath);
  }
  if (typeof res.locals.clientI18nJson !== 'function') {
    res.locals.clientI18nJson = (keys) => safeJsonScript(pickClientTranslations(meta.code, keys));
  }

  if (!res.locals.siteSettings) {
    res.locals.siteSettings = { ...DEFAULT_SETTINGS };
  }
  if (!res.locals.socialLinks) {
    res.locals.socialLinks = {};
  }
  if (!res.locals.whatsappUrl) {
    const waNum = res.locals.siteSettings.whatsapp_number || DEFAULT_SETTINGS.whatsapp_number;
    const waText = res.locals.t('whatsapp.defaultMessage');
    res.locals.whatsappUrl = `https://wa.me/${waNum}?text=${encodeURIComponent(waText)}`;
  }
  if (!res.locals.baseUrl) {
    res.locals.baseUrl = config.baseUrl;
  }
  if (!res.locals.currentPath) {
    res.locals.currentPath = req.strippedPath || detected.strippedPath || '/';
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
    return res.status(404).json({ ok: false, message: res.locals.t('errors.resourceNotFound') });
  }
  return res.status(404).render('public/404', {
    pageTitle: res.locals.t('seo.notFound.title', { siteTitle: res.locals.siteSettings.site_title }),
    metaDescription: res.locals.t('seo.notFound.description'),
    canonicalPath: res.locals.currentPath
  });
}

function errorHandler(err, req, res, _next) {
  if (res.headersSent) return;

  ensureSafeLocals(req, res);
  const langCode = res.locals.lang || DEFAULT_LANG;
  const t = res.locals.t;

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
    safeMessage = t('errors.sessionExpiredMessage');
  } else if (isDbOutage) {
    safeMessage = t('errors.dbOutageMessage');
  } else if (statusCode >= 500) {
    safeMessage = (!config.isProd && err && err.message && !err.sql && !err.sqlMessage)
      ? err.message
      : t('errors.serverErrorMessage');
  } else {
    safeMessage = (err && err.message && !err.sql && !err.sqlMessage)
      ? err.message
      : t('errors.badRequestMessage');
  }

  const wantsJson =
    req.originalUrl.startsWith('/api/') ||
    String(req.headers.accept || '').includes('application/json');

  if (wantsJson) {
    return res.status(statusCode).json({ ok: false, message: safeMessage });
  }

  const heading = isCsrf
    ? t('errors.sessionExpiredHeading')
    : (statusCode === 503
      ? t('errors.dbOutageHeading')
      : (statusCode === 404 ? t('errors.notFoundHeading') : t('errors.serverErrorHeading')));

  return res.status(statusCode).render(
    'public/error',
    {
      pageTitle: t('seo.error.title', { statusCode, siteTitle: res.locals.siteSettings.site_title }),
      metaDescription: t('seo.error.description'),
      canonicalPath: res.locals.currentPath,
      statusCode,
      heading,
      message: safeMessage
    },
    (renderErr, html) => {
      if (renderErr) {
        console.error('[Error View Fallback]', renderErr && renderErr.message ? renderErr.message : renderErr);
        return res.status(statusCode).type('html').send(buildStandaloneErrorHtml(statusCode, heading, safeMessage, langCode));
      }
      return res.send(html);
    }
  );
}

module.exports = { notFoundHandler, errorHandler };
