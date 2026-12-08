'use strict';

const { body, validationResult } = require('express-validator');
const {
  createMenuEnquiryTransaction,
  createQuoteEnquiryTransaction,
  EnquiryValidationError
} = require('../models/enquiryModel');
const { buildWhatsAppUrl } = require('../utils/whatsapp');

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

const validateMenuEnquiry = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage('Please enter your name (2 to 120 characters).'),
  body('phone')
    .trim()
    .custom((value) => {
      if (!normalizeIndianMobile(value)) {
        throw new Error('Enter a valid 10-digit Indian mobile number (optional +91).');
      }
      return true;
    }),
  body('event_type')
    .trim()
    .isIn(ALLOWED_EVENT_TYPES)
    .withMessage('Please select a valid event type.'),
  body('event_date')
    .trim()
    .isISO8601({ strict: true })
    .withMessage('Please choose a valid event date.')
    .custom((value) => {
      const todayIst = getTodayIstDateString();
      if (value < todayIst) {
        throw new Error('Event date must be today or a future date.');
      }
      return true;
    }),
  body('location')
    .trim()
    .isLength({ min: 2, max: 180 })
    .withMessage('Please enter the event location or area in/around Coimbatore.'),
  body('guests')
    .isInt({ min: 1, max: 10000 })
    .withMessage('Estimated guest count must be between 1 and 10,000.')
    .toInt(),
  body('notes')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Additional notes cannot exceed 500 characters.'),
  body('items')
    .isArray({ min: 1, max: 100 })
    .withMessage('Please select at least one dish from the menu.'),
  body('items.*.menu_item_id')
    .isInt({ min: 1 })
    .withMessage('Invalid dish ID.')
    .toInt(),
  body('items.*.quantity')
    .isInt({ min: 1, max: 9999 })
    .withMessage('Dish quantity must be between 1 and 9999.')
    .toInt()
];

function formatInr(amount) {
  return Number(amount).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: Number(amount) % 1 === 0 ? 0 : 2
  });
}

async function createEnquiry(req, res) {
  // Honeypot check (hidden field must stay blank)
  const hpVal = req.body && typeof req.body.company_website === 'string' ? req.body.company_website.trim() : '';
  if (hpVal.length > 0) {
    return res.status(400).json({
      ok: false,
      message: 'Unable to process your request. Please clear any autofilled hidden fields and try again.'
    });
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const fieldErrors = {};
    for (const err of errors.array({ onlyFirstError: true })) {
      const key = err.path.startsWith('items') ? 'items' : err.path;
      if (!fieldErrors[key]) fieldErrors[key] = err.msg;
    }
    return res.status(400).json({
      ok: false,
      message: Object.values(fieldErrors)[0] || 'Please check the highlighted fields.',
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
    const formattedTotal = formatInr(saved.estimatedTotal);
    const evDate = saved.deduplicated && saved.existingEnquiry ? (saved.existingEnquiry.event_date || cleanEventDate) : cleanEventDate;
    const evLoc = saved.deduplicated && saved.existingEnquiry ? (saved.existingEnquiry.location || cleanLocation) : cleanLocation;
    const evGuests = saved.deduplicated && saved.existingEnquiry ? (saved.existingEnquiry.guests || cleanGuests) : cleanGuests;
    const evNotes = saved.deduplicated && saved.existingEnquiry ? (saved.existingEnquiry.message || '') : cleanNotes;

    const whatsappUrl = buildWhatsAppUrl(res.locals.siteSettings.whatsapp_number, {
      itemLines,
      estimatedTotalText: `Estimated Total: ₹${formattedTotal} (approximate, excludes GST and transport)`,
      eventSummaryLine: `Event Date: ${evDate} / Location: ${evLoc} / Guests: ${evGuests} / Name: ${cleanName}`,
      notes: evNotes
    });

    return res.status(saved.deduplicated ? 200 : 201).json({
      ok: true,
      deduplicated: Boolean(saved.deduplicated),
      enquiryId: saved.enquiryId,
      estimatedTotal: saved.estimatedTotal,
      whatsappUrl
    });
  } catch (err) {
    if (err instanceof EnquiryValidationError) {
      return res.status(400).json({
        ok: false,
        message: err.message,
        fieldErrors: err.fieldErrors
      });
    }
    throw err;
  }
}

const validateQuoteEnquiry = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 120 })
    .withMessage('Please enter your name (2 to 120 characters).'),
  body('phone')
    .trim()
    .custom((value) => {
      if (!normalizeIndianMobile(value)) {
        throw new Error('Enter a valid 10-digit Indian mobile number (optional +91).');
      }
      return true;
    }),
  body('email')
    .optional({ values: 'falsy' })
    .trim()
    .isEmail()
    .withMessage('Please enter a valid email address.')
    .isLength({ max: 190 })
    .normalizeEmail(),
  body('event_type')
    .trim()
    .isIn(ALLOWED_EVENT_TYPES)
    .withMessage('Please select a valid event type.'),
  body('event_date')
    .trim()
    .isISO8601({ strict: true })
    .withMessage('Please choose a valid event date.')
    .custom((value) => {
      const todayIst = getTodayIstDateString();
      if (value < todayIst) {
        throw new Error('Event date must be today or a future date.');
      }
      return true;
    }),
  body('location')
    .trim()
    .isLength({ min: 2, max: 180 })
    .withMessage('Please enter the event location or area in/around Coimbatore.'),
  body('guests')
    .isInt({ min: 1, max: 10000 })
    .withMessage('Estimated guest count must be between 1 and 10,000.')
    .toInt(),
  body('package_id')
    .optional({ values: 'falsy' })
    .isInt({ min: 1 })
    .withMessage('Invalid package selection.')
    .toInt(),
  body('source')
    .optional({ values: 'falsy' })
    .trim()
    .isIn(['quote', 'package'])
    .withMessage('Invalid enquiry source.'),
  body('notes')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Additional notes cannot exceed 500 characters.')
];

async function createQuoteEnquiry(req, res) {
  const hpVal = req.body && typeof req.body.company_website === 'string' ? req.body.company_website.trim() : '';
  if (hpVal.length > 0) {
    return res.status(400).json({
      ok: false,
      message: 'Unable to process your request. Please clear any autofilled hidden fields and try again.'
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
      message: Object.values(fieldErrors)[0] || 'Please check the highlighted fields.',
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

    const waParts = {
      eventTypeLine: `Event Type: ${evType}`,
      eventSummaryLine: `Event Date: ${evDate} / Location: ${evLoc} / Guests: ${evGuests} / Name: ${cleanName}`,
      notes: evNotes
    };

    if (saved.packageDetails) {
      waParts.packageLine = `Selected Package: ${saved.packageDetails.name} (Est. ₹${formatInr(saved.packageDetails.price_per_head)}/guest)`;
      waParts.estimatedTotalText = `Estimated Total: ₹${formatInr(saved.estimatedTotal)} (approximate, excludes GST and transport)`;
    }

    const whatsappUrl = buildWhatsAppUrl(res.locals.siteSettings.whatsapp_number, waParts);

    return res.status(saved.deduplicated ? 200 : 201).json({
      ok: true,
      deduplicated: Boolean(saved.deduplicated),
      enquiryId: saved.enquiryId,
      estimatedTotal: saved.estimatedTotal,
      packageName: saved.packageDetails ? saved.packageDetails.name : null,
      whatsappUrl
    });
  } catch (err) {
    if (err instanceof EnquiryValidationError) {
      return res.status(400).json({
        ok: false,
        message: err.message,
        fieldErrors: err.fieldErrors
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
