'use strict';

const { body, validationResult } = require('express-validator');
const settingsModel = require('../models/settingsModel');
const { isValidWhatsAppNumber } = require('../utils/whatsapp');
const { setFlash } = require('../middleware/flash');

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
      tagline: settingsMap.tagline || 'Delicious Food, Memorable Moments',
      phone: settingsMap.phone || '',
      email: settingsMap.email || '',
      address: settingsMap.address || '',
      hours: settingsMap.hours || '',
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
  body('phone').trim().isLength({ min: 7, max: 30 }).withMessage('Please enter a valid contact phone number.'),
  body('email').trim().isEmail().withMessage('Please enter a valid contact email address.'),
  body('address').trim().isLength({ min: 5, max: 300 }).withMessage('Address must be 5 to 300 characters.'),
  body('hours').trim().isLength({ min: 3, max: 120 }).withMessage('Opening hours must be 3 to 120 characters.'),
  body('whatsapp_number')
    .trim()
    .custom((val) => {
      if (!isValidWhatsAppNumber(val)) {
        throw new Error('WhatsApp number must be 10–15 digits only in international format without + or spaces (e.g. 919842255511).');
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
        phone: req.body.phone || '',
        email: req.body.email || '',
        address: req.body.address || '',
        hours: req.body.hours || '',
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

  await settingsModel.updateSettingsAndSocialLinks(
    {
      site_title: String(req.body.site_title).trim(),
      tagline: String(req.body.tagline).trim(),
      phone: String(req.body.phone).trim(),
      email: String(req.body.email).trim(),
      address: String(req.body.address).trim(),
      hours: String(req.body.hours).trim(),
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
  parseAndValidateGoogleMapEmbed
};
