'use strict';

const {
  DEFAULT_LANG,
  LANGUAGES,
  LANGUAGE_LIST,
  LANG_COOKIE_NAME,
  LANG_COOKIE_MAX_AGE_MS
} = require('../config/i18n');
const { config } = require('../config/env');
const {
  translate,
  pickClientTranslations,
  safeJsonScript,
  formatDateForLocale,
  localizeUrl,
  detectLangFromPath,
  isAllowedLang,
  localized
} = require('../utils/i18n');

/**
 * Parse raw Cookie header cleanly without extra middleware dependency.
 */
function parseCookieValue(cookieHeader, name) {
  if (!cookieHeader) return '';
  const pairs = String(cookieHeader).split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const k = pair.slice(0, eqIdx).trim();
    if (k === name) {
      return decodeURIComponent(pair.slice(eqIdx + 1).trim());
    }
  }
  return '';
}

function buildUrlForFullPath(langCode, strippedPath, queryPart = '') {
  const localizedBase = localizeUrl(langCode, strippedPath || '/');
  return queryPart ? `${localizedBase}${queryPart}` : localizedBase;
}

/**
 * Populate i18n helpers and language metadata on res.locals for public, API, and error routes.
 * Never auto-redirects based on Accept-Language or cookie; first visit to '/' always serves English.
 */
function i18nMiddleware(req, res, next) {
  const pathOnly = req.path || '/';
  const rawOriginal = req.originalUrl || pathOnly;
  const qIdx = rawOriginal.indexOf('?');
  const queryPart = qIdx >= 0 ? rawOriginal.slice(qIdx) : '';

  let { lang, strippedPath } = detectLangFromPath(pathOnly);

  // For API requests (/api/*), allow explicit body/query lang validated against LANGUAGES.
  // If an explicit lang param/field is supplied and invalid, always fall back to DEFAULT_LANG ("en").
  if (pathOnly === '/api' || pathOnly.startsWith('/api/')) {
    const hasBodyLang = Boolean(req.body && req.body.lang !== undefined);
    const hasQueryLang = Boolean(req.query && req.query.lang !== undefined);
    const bodyLang = hasBodyLang && typeof req.body.lang === 'string' ? req.body.lang.trim() : '';
    const queryLang = hasQueryLang && typeof req.query.lang === 'string' ? req.query.lang.trim() : '';
    const cookieLang = parseCookieValue(req.headers.cookie, LANG_COOKIE_NAME);
    if (hasBodyLang) {
      lang = isAllowedLang(bodyLang) ? bodyLang : DEFAULT_LANG;
    } else if (hasQueryLang) {
      lang = isAllowedLang(queryLang) ? queryLang : DEFAULT_LANG;
    } else if (isAllowedLang(cookieLang)) {
      lang = cookieLang;
    } else {
      lang = DEFAULT_LANG;
    }
  }

  const meta = LANGUAGES[lang] || LANGUAGES[DEFAULT_LANG];

  // Remember functional choice when a visitor navigates to a non-default language prefix (e.g. /ta)
  if (req.method === 'GET' && meta.prefix && lang !== DEFAULT_LANG) {
    res.cookie(LANG_COOKIE_NAME, lang, {
      maxAge: LANG_COOKIE_MAX_AGE_MS,
      sameSite: 'lax',
      secure: config.isProd,
      httpOnly: false,
      path: '/'
    });
  }

  req.lang = meta.code;
  req.strippedPath = strippedPath;

  res.locals.lang = meta.code;
  res.locals.dir = meta.dir;
  res.locals.langMeta = meta;
  res.locals.languages = LANGUAGE_LIST;
  res.locals.intlLocale = meta.intlLocale;
  res.locals.ogLocale = meta.ogLocale;
  res.locals.alternateOgLocales = LANGUAGE_LIST.filter((l) => l.code !== meta.code).map((l) => l.ogLocale);
  res.locals.t = (key, vars) => translate(meta.code, key, vars);
  res.locals.localized = (row, field) => localized(row, field, meta.code);
  res.locals.formatDate = (dateInput, opts) => formatDateForLocale(meta.code, dateInput, opts);
  res.locals.url = (targetPath) => localizeUrl(meta.code, targetPath);
  res.locals.switchLangUrl = (targetLangCode) => buildUrlForFullPath(targetLangCode, strippedPath, queryPart);
  res.locals.langUrl = (targetLangCode, targetPath = strippedPath) => localizeUrl(targetLangCode, targetPath);
  res.locals.clientI18nJson = (keys) => safeJsonScript(pickClientTranslations(meta.code, keys));
  res.locals.currentPath = strippedPath;

  next();
}

module.exports = { i18nMiddleware };
