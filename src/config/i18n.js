'use strict';

const DEFAULT_LANG = 'en';

/**
 * Supported public languages registry.
 * Adding another language only requires adding one entry here and its JSON file under locales/.
 */
const LANGUAGES = {
  en: {
    code: 'en',
    prefix: '',
    dir: 'ltr',
    intlLocale: 'en-IN',
    ogLocale: 'en_IN',
    inLanguage: 'en-IN',
    nativeLabel: 'EN',
    switchAriaLabel: 'Switch to English',
    preloadLatin: true,
    fontsCss: '/vendor/fonts/fonts.css',
    localeFile: 'en.json'
  },
  ta: {
    code: 'ta',
    prefix: '/ta',
    dir: 'ltr',
    intlLocale: 'ta-IN',
    ogLocale: 'ta_IN',
    inLanguage: 'ta-IN',
    nativeLabel: 'தமிழ்',
    switchAriaLabel: 'தமிழ் மொழிக்கு மாற்றவும்',
    preloadLatin: false,
    fontsCss: '/vendor/fonts/fonts-ta.css',
    localeFile: 'ta.json'
  }
};

const LANGUAGE_LIST = Object.values(LANGUAGES);

const UNPREFIXED_PATH_PREFIXES = [
  '/admin',
  '/api',
  '/uploads',
  '/css',
  '/js',
  '/images',
  '/vendor',
  '/sitemap.xml',
  '/robots.txt',
  '/favicon'
];

module.exports = {
  DEFAULT_LANG,
  LANGUAGES,
  LANGUAGE_LIST,
  UNPREFIXED_PATH_PREFIXES,
  LANG_COOKIE_NAME: 'vks_lang',
  LANG_COOKIE_MAX_AGE_MS: 365 * 24 * 60 * 60 * 1000
};
