'use strict';

const settingsModel = require('../models/settingsModel');
const { normalizeWhatsAppNumber } = require('../utils/whatsapp');
const { config } = require('../config/env');

const DEFAULT_SETTINGS = {
  site_title: 'VKS Catering',
  tagline: 'Delicious Moments, Perfectly Served',
  tagline_ta: 'சுவையான தருணங்கள், சிறப்பான உபசரிப்பு',
  whatsapp_number: '918124754600',
  phone: '81247 54600',
  phone_2: '73737 34339',
  phone_3: '63837 56965',
  email: 'bookings@vkscatering.in',
  address: '1, Pattaiyam Thottam, Nesavalar Colony Road, Ondipudur, Coimbatore - 641016.',
  address_ta: '1, பட்டையம் தோட்டம், நெசவாளர் காலனி சாலை, ஒண்டிப்புதூர், கோயம்புத்தூர் - 641016.',
  hours: 'Mon - Sun: 7:00 AM - 10:00 PM',
  hours_ta: 'திங்கள் - ஞாயிறு: காலை 7:00 - இரவு 10:00',
  map_embed: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d15666.284!2d77.0585!3d11.0067!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3ba857f6d9e0f2b5%3A0x606b6a56e35c3e12!2sOndipudur%2C%20Coimbatore%2C%20Tamil%20Nadu%20641016!5e0!3m2!1sen!2sin!4v1700000000000'
};

/**
 * Format an Indian 10-digit mobile number into { tel: '+91XXXXXXXXXX', display: 'XXXXX XXXXX' }.
 * @param {string} raw
 * @returns {{ tel: string, display: string, digits10: string }|null}
 */
function parseIndianPhoneEntry(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  let digits = trimmed.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (/^[6-9]\d{9}$/.test(digits)) {
    return {
      tel: `+91${digits}`,
      display: `${digits.slice(0, 5)} ${digits.slice(5)}`,
      digits10: digits
    };
  }

  return {
    tel: trimmed.replace(/\s+/g, ''),
    display: trimmed,
    digits10: digits
  };
}

/**
 * Build deduplicated list of phone link objects from siteSettings (phone, phone_2, phone_3).
 * @param {object} siteSettings
 * @returns {Array<{ tel: string, display: string, digits10: string }>}
 */
function buildPhoneLinks(siteSettings = {}) {
  const rawList = [siteSettings.phone, siteSettings.phone_2, siteSettings.phone_3];
  const seen = new Set();
  const result = [];

  for (const raw of rawList) {
    const parsed = parseIndianPhoneEntry(raw);
    if (!parsed || !parsed.tel || seen.has(parsed.tel)) continue;
    seen.add(parsed.tel);
    result.push(parsed);
  }

  return result;
}

/**
 * Load site settings and social links into res.locals for every request.
 */
async function loadSiteContext(req, res, next) {
  try {
    const [settingsMap, socialLinks] = await Promise.all([
      settingsModel.getSettingsMap(),
      settingsModel.getSocialLinks()
    ]);

    const mergedSettings = { ...DEFAULT_SETTINGS, ...settingsMap };
    const waNumber = normalizeWhatsAppNumber(mergedSettings.whatsapp_number);
    mergedSettings.whatsapp_number = waNumber;

    const defaultWaGreeting = typeof res.locals.t === 'function'
      ? res.locals.t('whatsapp.defaultMessage')
      : 'Hello VKS Catering, I would like to enquire about catering.';

    res.locals.siteSettings = mergedSettings;
    res.locals.sitePhones = buildPhoneLinks(mergedSettings);
    res.locals.socialLinks = socialLinks || {};
    res.locals.whatsappUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(defaultWaGreeting)}`;
    if (!res.locals.currentPath) {
      res.locals.currentPath = req.strippedPath || req.path;
    }
    res.locals.baseUrl = config.baseUrl;
    res.locals.currentYear = new Date().getFullYear();
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  loadSiteContext,
  DEFAULT_SETTINGS,
  parseIndianPhoneEntry,
  buildPhoneLinks
};
