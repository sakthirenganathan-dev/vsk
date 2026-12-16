'use strict';

const fs = require('fs');
const path = require('path');
const { DEFAULT_LANG, LANGUAGES, UNPREFIXED_PATH_PREFIXES } = require('../config/i18n');
const { config } = require('../config/env');

const LOCALES_DIR = path.resolve(__dirname, '..', '..', 'locales');
const localeCache = new Map();
const warnedMissingKeys = new Set();

function loadLocaleData(langCode) {
  const code = LANGUAGES[langCode] ? langCode : DEFAULT_LANG;
  if (localeCache.has(code)) {
    return localeCache.get(code);
  }
  const filePath = path.join(LOCALES_DIR, LANGUAGES[code].localeFile);
  if (!fs.existsSync(filePath)) {
    localeCache.set(code, {});
    return {};
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  localeCache.set(code, parsed);
  return parsed;
}

function reloadLocales() {
  localeCache.clear();
  for (const code of Object.keys(LANGUAGES)) {
    loadLocaleData(code);
  }
}

function getNestedValue(obj, keyPath) {
  if (!obj || typeof obj !== 'object' || !keyPath) return undefined;
  const parts = String(keyPath).split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, part)) {
      return undefined;
    }
    cur = cur[part];
  }
  return cur;
}

function interpolate(template, vars = {}) {
  if (typeof template !== 'string') return '';
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) => {
    if (Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== undefined && vars[name] !== null) {
      return String(vars[name]);
    }
    return match;
  });
}

/**
 * Translate a dot-separated key in `langCode` with `{var}` interpolation.
 * Missing Tamil key falls back to English and logs a warning in development.
 * A key missing in both files shows the key name in development and '' in production.
 */
function translate(langCode, key, vars = {}) {
  const code = LANGUAGES[langCode] ? langCode : DEFAULT_LANG;
  const targetLocale = loadLocaleData(code);
  let val = getNestedValue(targetLocale, key);

  if (typeof val !== 'string' || val.length === 0) {
    if (code !== DEFAULT_LANG) {
      if (!config.isProd) {
        const warnId = `${code}:${key}`;
        if (!warnedMissingKeys.has(warnId)) {
          warnedMissingKeys.add(warnId);
          console.warn(`[i18n] Missing translation for "${key}" in "${code}", falling back to "${DEFAULT_LANG}"`);
        }
      }
      const fallbackLocale = loadLocaleData(DEFAULT_LANG);
      val = getNestedValue(fallbackLocale, key);
    }
  }

  if (typeof val !== 'string' || val.length === 0) {
    if (!config.isProd) {
      const warnId = `both:${key}`;
      if (!warnedMissingKeys.has(warnId)) {
        warnedMissingKeys.add(warnId);
        console.warn(`[i18n] Missing translation key "${key}" in both "${code}" and "${DEFAULT_LANG}"`);
      }
      return String(key);
    }
    return '';
  }

  return interpolate(val, vars);
}

/**
 * Resolve a subset of dotted translation keys into a flat dictionary for `#vksI18n`.
 */
function pickClientTranslations(langCode, keys = []) {
  const dict = {};
  for (const k of keys) {
    dict[k] = translate(langCode, k);
  }
  return dict;
}

/**
 * Safely serialize an object for <script type="application/json">.
 */
function safeJsonScript(data) {
  return JSON.stringify(data || {})
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Format date using Intl.DateTimeFormat with Western (Latin) digits.
 */
function formatDateForLocale(langCode, dateInput, options = { year: 'numeric', month: 'short', day: 'numeric' }) {
  const meta = LANGUAGES[langCode] || LANGUAGES[DEFAULT_LANG];
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(meta.intlLocale, {
    ...options,
    numberingSystem: 'latn'
  }).format(d);
}

/**
 * Build a language-prefixed internal URL while keeping system/external paths unprefixed.
 */
function localizeUrl(langCode, targetPath) {
  const raw = String(targetPath || '/');
  if (
    !raw ||
    raw.startsWith('#') ||
    raw.startsWith('http://') ||
    raw.startsWith('https://') ||
    raw.startsWith('mailto:') ||
    raw.startsWith('tel:')
  ) {
    return raw;
  }

  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  for (const prefix of UNPREFIXED_PATH_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`) || normalized.startsWith(`${prefix}?`)) {
      return normalized;
    }
  }

  const meta = LANGUAGES[langCode] || LANGUAGES[DEFAULT_LANG];
  if (!meta.prefix) {
    return normalized;
  }

  if (normalized === '/') {
    return meta.prefix;
  }
  if (normalized.startsWith('/?')) {
    return `${meta.prefix}${normalized.slice(1)}`;
  }
  if (normalized.startsWith('/#')) {
    return `${meta.prefix}${normalized.slice(1)}`;
  }
  return `${meta.prefix}${normalized}`;
}

/**
 * Extract language code and stripped path from an incoming request URL path.
 */
function detectLangFromPath(reqPath) {
  const p = String(reqPath || '/');
  for (const meta of Object.values(LANGUAGES)) {
    if (!meta.prefix) continue;
    if (p === meta.prefix || p === `${meta.prefix}/`) {
      return { lang: meta.code, strippedPath: '/' };
    }
    if (p.startsWith(`${meta.prefix}/`)) {
      return { lang: meta.code, strippedPath: p.slice(meta.prefix.length) || '/' };
    }
  }
  return { lang: DEFAULT_LANG, strippedPath: p || '/' };
}

function isAllowedLang(raw) {
  return Boolean(raw && Object.prototype.hasOwnProperty.call(LANGUAGES, String(raw).trim()));
}

/**
 * Return the localized column value (e.g. row[field + '_ta']) when lang !== 'en' and non-empty,
 * otherwise fall back cleanly to the English base field.
 */
function localized(row, field, langCode = DEFAULT_LANG) {
  if (!row || !field) return '';
  if (langCode && langCode !== DEFAULT_LANG) {
    const code = LANGUAGES[langCode] ? langCode : DEFAULT_LANG;
    if (code !== DEFAULT_LANG) {
      const val = row[`${field}_${code}`];
      if (typeof val === 'string' && val.trim().length > 0) {
        return val.trim();
      }
    }
  }
  const baseVal = row[field];
  return baseVal !== undefined && baseVal !== null ? String(baseVal) : '';
}

module.exports = {
  translate,
  pickClientTranslations,
  safeJsonScript,
  formatDateForLocale,
  localizeUrl,
  detectLangFromPath,
  isAllowedLang,
  localized,
  loadLocaleData,
  reloadLocales,
  getNestedValue
};
