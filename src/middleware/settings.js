'use strict';

const settingsModel = require('../models/settingsModel');
const { normalizeWhatsAppNumber } = require('../utils/whatsapp');
const { config } = require('../config/env');

const DEFAULT_SETTINGS = {
  site_title: 'VKS Catering',
  tagline: 'Delicious Food, Memorable Moments',
  whatsapp_number: '919842255511',
  phone: '+91 98422 55511',
  email: 'bookings@vkscatering.in',
  address: '42, Diwan Bahadur Road, RS Puram, Coimbatore, Tamil Nadu 641002',
  hours: 'Mon - Sun: 7:00 AM - 10:00 PM',
  map_embed: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d15665.120266070586!2d76.9422!3d11.0098!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3ba859af2f971cb5%3A0x2fc1c81e183ed282!2sR.S.%20Puram%2C%20Coimbatore%2C%20Tamil%20Nadu!5e0!3m2!1sen!2sin!4v1700000000000',
  gst_note: 'All totals are estimates excluding GST and transport charges.'
};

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

    res.locals.siteSettings = mergedSettings;
    res.locals.socialLinks = socialLinks || {};
    res.locals.whatsappUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent('Hello VKS Catering, I would like to enquire about catering.')}`;
    res.locals.currentPath = req.path;
    res.locals.baseUrl = config.baseUrl;
    res.locals.currentYear = new Date().getFullYear();
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { loadSiteContext, DEFAULT_SETTINGS };
