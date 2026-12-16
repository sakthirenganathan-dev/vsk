'use strict';

const { body, validationResult } = require('express-validator');
const settingsModel = require('../models/settingsModel');
const { isValidWhatsAppNumber } = require('../utils/whatsapp');
const { setFlash } = require('../middleware/flash');

/**
 * Normalize and validate an Indian 10-digit mobile number.
 * Accepts 10 digits starting with 6-9, with optional spaces/dashes or +91 prefix.
 * Returns formatted 'XXXXX XXXXX' on valid input, or null otherwise.
 * @param {string} raw
 * @returns {string|null}
 */
function normalizeSettingsIndianPhone(raw) {
  let digits = String(raw || '').trim().replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return null;
  }
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/**
 * Extract src URL if admin pasted an <iframe> tag, and strictly allow only
 * https://www.google.com/maps/embed... URLs.
 * @param {string} raw
 * @returns {string|null}
 */
function parseAndValidateGoogleMapEmbed(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (/<iframe\b/i.test(trimmed)) {
    const m = trimmed.match(/<iframe\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    if (!m) return null;
    candidate = (m[1] || m[2] || '').replace(/&amp;/g, '&').trim();
  }

  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'www.google.com' &&
      parsed.pathname.startsWith('/maps/embed')
    ) {
      return parsed.toString();
    }
    return null;
  } catch (_) {
    return null;
  }
}

/**
 * Validate optional HTTPS social URL against allowed platform domains.
 */
function isValidPlatformUrl(raw, allowedHosts) {
  const val = String(raw || '').trim();
  if (!val) return true;
  try {
    const u = new URL(val);
    return u.protocol === 'https:' && allowedHosts.includes(u.hostname.toLowerCase());
  } catch (_) {
    return false;
  }
}

async function renderSettings(req, res) {
  const [settingsMap, socialLinks] = await Promise.all([
    settingsModel.getSettingsMap(),
    settingsModel.getSocialLinks()
  ]);

  res.render('admin/settings', {
    pageTitle: 'Social Media & Settings — VKS Catering Admin',
    formValues: {
      site_title: settingsMap.site_title || 'VKS Catering',
      tagline: settingsMap.tagline || 'Delicious Moments, Perfectly Served',
      tagline_ta: settingsMap.tagline_ta || '',
      phone: settingsMap.phone || '',
      phone_2: settingsMap.phone_2 || '',
      phone_3: settingsMap.phone_3 || '',
      email: settingsMap.email || '',
      address: settingsMap.address || '',
      address_ta: settingsMap.address_ta || '',
      hours: settingsMap.hours || '',
      hours_ta: settingsMap.hours_ta || '',
      whatsapp_number: settingsMap.whatsapp_number || '',
      map_embed: settingsMap.map_embed || '',
      youtube: socialLinks.youtube || '',
      facebook: socialLinks.facebook || '',
      instagram: socialLinks.instagram || '',
      google_map: socialLinks.google_map || ''
    },
    formError: null
  });
}

const validateSettings = [
  body('site_title').trim().isLength({ min: 2, max: 80 }).withMessage('Site title must be 2 to 80 characters.'),
  body('tagline').trim().isLength({ min: 2, max: 140 }).withMessage('Tagline must be 2 to 140 characters.'),
  body('tagline_ta').optional({ values: 'falsy' }).trim().isLength({ max: 140 }).withMessage('Tamil tagline cannot exceed 140 characters.'),
  body('phone')
    .trim()
    .custom((val) => {
      if (!normalizeSettingsIndianPhone(val)) {
        throw new Error('Primary Phone must be a valid 10-digit Indian mobile number (e.g. 81247 54600).');
      }
      return true;
    }),
  body('phone_2')
    .optional({ values: 'falsy' })
    .trim()
    .custom((val) => {
      if (!normalizeSettingsIndianPhone(val)) {
        throw new Error('Second Phone must be a valid 10-digit Indian mobile number (or leave blank).');
      }
      return true;
    }),
  body('phone_3')
    .optional({ values: 'falsy' })
    .trim()
    .custom((val) => {
      if (!normalizeSettingsIndianPhone(val)) {
        throw new Error('Third Phone must be a valid 10-digit Indian mobile number (or leave blank).');
      }
      return true;
    }),
  body('email').trim().isEmail().withMessage('Please enter a valid contact email address.'),
  body('address').trim().isLength({ min: 5, max: 300 }).withMessage('Address must be 5 to 300 characters.'),
  body('address_ta').optional({ values: 'falsy' }).trim().isLength({ max: 300 }).withMessage('Tamil address cannot exceed 300 characters.'),
  body('hours').trim().isLength({ min: 3, max: 120 }).withMessage('Opening hours must be 3 to 120 characters.'),
  body('hours_ta').optional({ values: 'falsy' }).trim().isLength({ max: 120 }).withMessage('Tamil opening hours cannot exceed 120 characters.'),
  body('whatsapp_number')
    .trim()
    .custom((val) => {
      if (!isValidWhatsAppNumber(val)) {
        throw new Error('WhatsApp number must be 10–15 digits only in international format without + or spaces (e.g. 918124754600).');
      }
      return true;
    }),
  body('map_embed')
    .trim()
    .custom((val) => {
      if (!parseAndValidateGoogleMapEmbed(val)) {
        throw new Error('Google Map Embed must be an https://www.google.com/maps/embed URL (or an iframe containing that src).');
      }
      return true;
    }),
  body('youtube')
    .optional({ values: 'falsy' })
    .trim()
    .custom((val) => {
      if (!isValidPlatformUrl(val, ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'])) {
        throw new Error('YouTube URL must start with https:// and use youtube.com or youtu.be.');
      }
      return true;
    }),
  body('facebook')
    .optional({ values: 'falsy' })
    .trim()
    .custom((val) => {
      if (!isValidPlatformUrl(val, ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com'])) {
        throw new Error('Facebook URL must start with https:// and use facebook.com or fb.com.');
      }
      return true;
    }),
  body('instagram')
    .optional({ values: 'falsy' })
    .trim()
    .custom((val) => {
      if (!isValidPlatformUrl(val, ['instagram.com', 'www.instagram.com'])) {
        throw new Error('Instagram URL must start with https:// and use instagram.com.');
      }
      return true;
    }),
  body('google_map')
    .optional({ values: 'falsy' })
    .trim()
    .custom((val) => {
      if (!isValidPlatformUrl(val, ['google.com', 'www.google.com', 'maps.google.com', 'maps.app.goo.gl', 'goo.gl'])) {
        throw new Error('Google Maps link must start with https:// and use a Google Maps domain.');
      }
      return true;
    })
];

async function updateSettings(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).render('admin/settings', {
      pageTitle: 'Social Media & Settings — VKS Catering Admin',
      formValues: {
        site_title: req.body.site_title || '',
        tagline: req.body.tagline || '',
        tagline_ta: req.body.tagline_ta || '',
        phone: req.body.phone || '',
        phone_2: req.body.phone_2 || '',
        phone_3: req.body.phone_3 || '',
        email: req.body.email || '',
        address: req.body.address || '',
        address_ta: req.body.address_ta || '',
        hours: req.body.hours || '',
        hours_ta: req.body.hours_ta || '',
        whatsapp_number: req.body.whatsapp_number || '',
        map_embed: req.body.map_embed || '',
        youtube: req.body.youtube || '',
        facebook: req.body.facebook || '',
        instagram: req.body.instagram || '',
        google_map: req.body.google_map || ''
      },
      formError: errors.array({ onlyFirstError: true })[0].msg
    });
  }

  const cleanMapEmbed = parseAndValidateGoogleMapEmbed(req.body.map_embed);
  const cleanWa = String(req.body.whatsapp_number).trim();
  const cleanPhone1 = normalizeSettingsIndianPhone(req.body.phone);
  const cleanPhone2 = req.body.phone_2 ? (normalizeSettingsIndianPhone(req.body.phone_2) || '') : '';
  const cleanPhone3 = req.body.phone_3 ? (normalizeSettingsIndianPhone(req.body.phone_3) || '') : '';

  await settingsModel.updateSettingsAndSocialLinks(
    {
      site_title: String(req.body.site_title).trim(),
      tagline: String(req.body.tagline).trim(),
      tagline_ta: req.body.tagline_ta ? String(req.body.tagline_ta).trim() : '',
      phone: cleanPhone1,
      phone_2: cleanPhone2,
      phone_3: cleanPhone3,
      email: String(req.body.email).trim(),
      address: String(req.body.address).trim(),
      address_ta: req.body.address_ta ? String(req.body.address_ta).trim() : '',
      hours: String(req.body.hours).trim(),
      hours_ta: req.body.hours_ta ? String(req.body.hours_ta).trim() : '',
      whatsapp_number: cleanWa,
      map_embed: cleanMapEmbed
    },
    {
      youtube: req.body.youtube ? String(req.body.youtube).trim() : '',
      facebook: req.body.facebook ? String(req.body.facebook).trim() : '',
      instagram: req.body.instagram ? String(req.body.instagram).trim() : '',
      google_map: req.body.google_map ? String(req.body.google_map).trim() : ''
    }
  );

  setFlash(req, 'success', 'Site settings and social links updated successfully.');
  return res.redirect('/admin/settings');
}

module.exports = {
  renderSettings,
  validateSettings,
  updateSettings,
  parseAndValidateGoogleMapEmbed,
  normalizeSettingsIndianPhone
};
