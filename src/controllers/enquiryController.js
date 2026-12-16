'use strict';

const { body, validationResult } = require('express-validator');
const {
  createMenuEnquiryTransaction,
  createQuoteEnquiryTransaction,
  EnquiryValidationError
} = require('../models/enquiryModel');
const { buildWhatsAppUrl } = require('../utils/whatsapp');
const { translate, localized } = require('../utils/i18n');
const { DEFAULT_LANG } = require('../config/i18n');

function getTodayIstDateString() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

/**
 * Normalize Indian mobile number with optional +91/91 prefix.
 * Returns 10-digit string or null if invalid.
 */
function normalizeIndianMobile(raw) {
  const compact = String(raw || '').replace(/[\s()-]/g, '');
  const match = compact.match(/^(?:\+?91)?([6-9]\d{9})$/);
  return match ? match[1] : null;
}

const ALLOWED_EVENT_TYPES = [
  'Wedding',
  'Engagement / Reception',
  'Birthday / Party',
  'Corporate Event',
  'Housewarming / Function',
  'Outdoor / Festival',
  'Other'
];

function translateEnquiryValidationError(err, langCode) {
  if (!err.i18nMeta) {
    return { message: err.message, fieldErrors: err.fieldErrors || {} };
  }
  const message = err.i18nMeta.messageKey
    ? translate(langCode, err.i18nMeta.messageKey)
    : err.message;
  const fieldErrors = {};
  if (err.i18nMeta.fieldErrorKeys) {
    for (const [k, kPath] of Object.entries(err.i18nMeta.fieldErrorKeys)) {
      fieldErrors[k] = translate(langCode, kPath);
    }
  }
  return { message, fieldErrors };
}

const validateMenuEnquiry = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.nameLength')),
  body('phone')
    .trim()
    .custom((value, { req }) => {
      if (!normalizeIndianMobile(value)) {
        throw new Error(translate(req.lang || DEFAULT_LANG, 'forms.errors.phoneInvalid'));
      }
      return true;
    }),
  body('event_type')
    .trim()
    .isIn(ALLOWED_EVENT_TYPES)
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.eventTypeInvalid')),
  body('event_date')
    .trim()
    .isISO8601({ strict: true })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.eventDateInvalid'))
    .custom((value, { req }) => {
      const todayIst = getTodayIstDateString();
      if (value < todayIst) {
        throw new Error(translate(req.lang || DEFAULT_LANG, 'forms.errors.eventDatePast'));
      }
      return true;
    }),
  body('location')
    .trim()
    .isLength({ min: 2, max: 180 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.locationLength')),
  body('guests')
    .isInt({ min: 1, max: 10000 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.guestsRange'))
    .toInt(),
  body('notes')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 500 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.notesMax')),
  body('items')
    .isArray({ min: 1, max: 100 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.itemsRequired')),
  body('items.*.menu_item_id')
    .isInt({ min: 1 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.itemIdInvalid'))
    .toInt(),
  body('items.*.quantity')
    .isInt({ min: 1, max: 9999 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.itemQtyRange'))
    .toInt()
];

async function createEnquiry(req, res) {
  const langCode = req.lang || DEFAULT_LANG;
  const hpVal = req.body && typeof req.body.company_website === 'string' ? req.body.company_website.trim() : '';
  if (hpVal.length > 0) {
    return res.status(400).json({
      ok: false,
      message: translate(langCode, 'forms.errors.honeypot')
    });
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const fieldErrors = {};
    for (const err of errors.array({ onlyFirstError: true })) {
      if (!fieldErrors[err.path]) fieldErrors[err.path] = err.msg;
    }
    return res.status(400).json({
      ok: false,
      message: Object.values(fieldErrors)[0] || translate(langCode, 'forms.errors.checkHighlighted'),
      fieldErrors
    });
  }

  const phoneNormalized = normalizeIndianMobile(req.body.phone);
  const cleanName = String(req.body.name).trim();
  const cleanEventType = String(req.body.event_type).trim();
  const cleanEventDate = String(req.body.event_date).trim();
  const cleanLocation = String(req.body.location).trim();
  const cleanGuests = Number(req.body.guests);
  const cleanNotes = req.body.notes ? String(req.body.notes).trim() : '';

  try {
    const saved = await createMenuEnquiryTransaction({
      lang: langCode,
      name: cleanName,
      phoneNormalized,
      eventType: cleanEventType,
      eventDate: cleanEventDate,
      location: cleanLocation,
      guests: cleanGuests,
      notes: cleanNotes,
      items: req.body.items
    });

    const itemLines = saved.snapshotItems.map((it) => `- ${it.itemName} x ${it.quantity}`);
    const evDate = saved.deduplicated && saved.existingEnquiry ? (saved.existingEnquiry.event_date || cleanEventDate) : cleanEventDate;
    const evLoc = saved.deduplicated && saved.existingEnquiry ? (saved.existingEnquiry.location || cleanLocation) : cleanLocation;
    const evGuests = saved.deduplicated && saved.existingEnquiry ? (saved.existingEnquiry.guests || cleanGuests) : cleanGuests;
    const evNotes = saved.deduplicated && saved.existingEnquiry ? (saved.existingEnquiry.message || '') : cleanNotes;

    const whatsappUrl = buildWhatsAppUrl(res.locals.siteSettings.whatsapp_number, {
      lang: langCode,
      enquiryId: saved.enquiryId,
      itemLines,
      eventSummaryLine: translate(langCode, 'whatsapp.eventSummary', {
        date: evDate,
        location: evLoc,
        guests: evGuests,
        name: cleanName
      }),
      notes: evNotes
    });

    return res.status(saved.deduplicated ? 200 : 201).json({
      ok: true,
      deduplicated: Boolean(saved.deduplicated),
      enquiryId: saved.enquiryId,
      whatsappUrl
    });
  } catch (err) {
    if (err instanceof EnquiryValidationError) {
      const localized = translateEnquiryValidationError(err, langCode);
      return res.status(400).json({
        ok: false,
        message: localized.message,
        fieldErrors: localized.fieldErrors
      });
    }
    throw err;
  }
}

const validateQuoteEnquiry = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.nameLength')),
  body('phone')
    .trim()
    .custom((value, { req }) => {
      if (!normalizeIndianMobile(value)) {
        throw new Error(translate(req.lang || DEFAULT_LANG, 'forms.errors.phoneInvalid'));
      }
      return true;
    }),
  body('email')
    .optional({ values: 'falsy' })
    .trim()
    .isEmail()
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.emailInvalid'))
    .normalizeEmail(),
  body('event_type')
    .trim()
    .isIn(ALLOWED_EVENT_TYPES)
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.eventTypeInvalid')),
  body('event_date')
    .trim()
    .isISO8601({ strict: true })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.eventDateInvalid'))
    .custom((value, { req }) => {
      const todayIst = getTodayIstDateString();
      if (value < todayIst) {
        throw new Error(translate(req.lang || DEFAULT_LANG, 'forms.errors.eventDatePast'));
      }
      return true;
    }),
  body('location')
    .trim()
    .isLength({ min: 2, max: 180 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.locationLength')),
  body('guests')
    .isInt({ min: 1, max: 10000 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.guestsRange'))
    .toInt(),
  body('package_id')
    .optional({ values: 'falsy' })
    .isInt({ min: 1 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.packageIdInvalid'))
    .toInt(),
  body('notes')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 500 })
    .withMessage((_v, { req }) => translate(req.lang || DEFAULT_LANG, 'forms.errors.notesMax'))
];

async function createQuoteEnquiry(req, res) {
  const langCode = req.lang || DEFAULT_LANG;
  const hpVal = req.body && typeof req.body.company_website === 'string' ? req.body.company_website.trim() : '';
  if (hpVal.length > 0) {
    return res.status(400).json({
      ok: false,
      message: translate(langCode, 'forms.errors.honeypot')
    });
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const fieldErrors = {};
    for (const err of errors.array({ onlyFirstError: true })) {
      if (!fieldErrors[err.path]) fieldErrors[err.path] = err.msg;
    }
    return res.status(400).json({
      ok: false,
      message: Object.values(fieldErrors)[0] || translate(langCode, 'forms.errors.checkHighlighted'),
      fieldErrors
    });
  }

  const phoneNormalized = normalizeIndianMobile(req.body.phone);
  const cleanName = String(req.body.name).trim();
  const cleanEmail = req.body.email ? String(req.body.email).trim() : null;
  const cleanEventType = String(req.body.event_type).trim();
  const cleanEventDate = String(req.body.event_date).trim();
  const cleanLocation = String(req.body.location).trim();
  const cleanGuests = Number(req.body.guests);
  const cleanPackageId = req.body.package_id ? Number(req.body.package_id) : null;
  const cleanSource = req.body.source === 'package' ? 'package' : 'quote';
  const cleanNotes = req.body.notes ? String(req.body.notes).trim() : '';

  try {
    const saved = await createQuoteEnquiryTransaction({
      lang: langCode,
      name: cleanName,
      phoneNormalized,
      email: cleanEmail,
      eventType: cleanEventType,
      eventDate: cleanEventDate,
      location: cleanLocation,
      guests: cleanGuests,
      packageId: cleanPackageId,
      source: cleanSource,
      notes: cleanNotes
    });

    const ex = saved.deduplicated && saved.existingEnquiry ? saved.existingEnquiry : null;
    const evType = ex ? (ex.event_type || cleanEventType) : cleanEventType;
    const evDate = ex ? (ex.event_date || cleanEventDate) : cleanEventDate;
    const evLoc = ex ? (ex.location || cleanLocation) : cleanLocation;
    const evGuests = ex ? (ex.guests || cleanGuests) : cleanGuests;
    let evNotes = cleanNotes;
    if (ex) {
      const rawMsg = String(ex.message || '');
      const prefix = saved.packageDetails ? `[Package: ${saved.packageDetails.name}]` : '';
      evNotes = prefix && rawMsg.startsWith(prefix) ? rawMsg.slice(prefix.length).trim() : rawMsg;
    }

    const translatedEventType = translate(langCode, `eventTypes.${evType}`) || evType;
    const waParts = {
      lang: langCode,
      enquiryId: saved.enquiryId,
      eventTypeLine: translate(langCode, 'whatsapp.eventType', { type: translatedEventType }),
      eventSummaryLine: translate(langCode, 'whatsapp.eventSummary', {
        date: evDate,
        location: evLoc,
        guests: evGuests,
        name: cleanName
      }),
      notes: evNotes
    };

    const englishPkgName = saved.packageDetails ? saved.packageDetails.name : null;
    const localizedPkgName = saved.packageDetails
      ? localized(saved.packageDetails, 'name', langCode)
      : null;

    if (englishPkgName) {
      waParts.packageLine = translate(langCode, 'whatsapp.selectedPackage', { name: englishPkgName });
    }

    const whatsappUrl = buildWhatsAppUrl(res.locals.siteSettings.whatsapp_number, waParts);

    return res.status(saved.deduplicated ? 200 : 201).json({
      ok: true,
      deduplicated: Boolean(saved.deduplicated),
      enquiryId: saved.enquiryId,
      packageName: localizedPkgName,
      whatsappUrl
    });
  } catch (err) {
    if (err instanceof EnquiryValidationError) {
      const localized = translateEnquiryValidationError(err, langCode);
      return res.status(400).json({
        ok: false,
        message: localized.message,
        fieldErrors: localized.fieldErrors
      });
    }
    throw err;
  }
}

module.exports = {
  validateMenuEnquiry,
  createEnquiry,
  validateQuoteEnquiry,
  createQuoteEnquiry,
  ALLOWED_EVENT_TYPES,
  getTodayIstDateString
};
