'use strict';

const { body, validationResult } = require('express-validator');
const enquiryModel = require('../models/enquiryModel');
const { formatCustomerWhatsAppNumber } = require('../utils/whatsapp');
const { formatInr } = require('./adminDashboardController');

const ALLOWED_ENQUIRY_STATUSES = ['new', 'contacted', 'pending', 'confirmed', 'lost'];
const ALLOWED_SOURCES = ['menu', 'quote', 'package'];

async function listEnquiries(req, res) {
  const filters = {
    page: Math.max(1, parseInt(req.query.page, 10) || 1),
    q: typeof req.query.q === 'string' ? req.query.q.trim() : '',
    status: ALLOWED_ENQUIRY_STATUSES.includes(req.query.status) ? req.query.status : 'all',
    source: ALLOWED_SOURCES.includes(req.query.source) ? req.query.source : 'all',
    dateFrom: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date_from || '')) ? req.query.date_from : '',
    dateTo: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date_to || '')) ? req.query.date_to : '',
    sort: ['created_desc', 'created_asc', 'event_asc', 'event_desc'].includes(req.query.sort) ? req.query.sort : 'created_desc'
  };

  const result = await enquiryModel.listEnquiries({
    page: filters.page,
    limit: 20,
    q: filters.q,
    status: filters.status,
    source: filters.source,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    sort: filters.sort
  });

  res.render('admin/enquiries', {
    pageTitle: 'Enquiries — VKS Catering Admin',
    enquiries: result.rows,
    pagination: {
      page: result.page,
      totalPages: result.totalPages,
      total: result.total,
      limit: result.limit
    },
    filters,
    statuses: ALLOWED_ENQUIRY_STATUSES,
    sources: ALLOWED_SOURCES,
    formatInr
  });
}

async function viewEnquiry(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) {
    return res.status(404).render('admin/not-found', {
      pageTitle: 'Enquiry Not Found — VKS Catering Admin',
      message: 'Invalid enquiry ID.'
    });
  }

  const data = await enquiryModel.getEnquiryById(id);
  if (!data) {
    return res.status(404).render('admin/not-found', {
      pageTitle: 'Enquiry Not Found — VKS Catering Admin',
      message: `Enquiry #${id} was not found.`
    });
  }

  const { enquiry, items, existingBooking } = data;
  const waDigits = formatCustomerWhatsAppNumber(enquiry.customer_phone);
  const dateLabel = enquiry.event_date ? String(enquiry.event_date) : 'your upcoming event';
  const greeting = `Hello ${enquiry.customer_name}, thank you for contacting VKS Catering regarding your ${enquiry.event_type} enquiry on ${dateLabel}. Here is an update on your quotation:`;
  const replyWaUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(greeting)}`;

  res.render('admin/enquiry-detail', {
    pageTitle: `Enquiry #${enquiry.id} — VKS Catering Admin`,
    enquiry,
    items,
    existingBooking,
    replyWaUrl,
    statuses: ALLOWED_ENQUIRY_STATUSES,
    formatInr,
    savedNotice: req.query.saved === '1' ? 'Enquiry status and notes updated.' : null,
    errorNotice: req.query.error || null
  });
}

const validateEnquiryUpdate = [
  body('status')
    .trim()
    .isIn(ALLOWED_ENQUIRY_STATUSES)
    .withMessage('Invalid status value.'),
  body('notes')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 2000 })
    .withMessage('Notes cannot exceed 2000 characters.')
];

async function updateEnquiry(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/enquiries');

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const msg = encodeURIComponent(errors.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/admin/enquiries/${id}?error=${msg}`);
  }

  await enquiryModel.updateEnquiryStatusAndNotes(id, {
    status: String(req.body.status).trim(),
    notes: req.body.notes ? String(req.body.notes).trim() : ''
  });

  return res.redirect(`/admin/enquiries/${id}?saved=1`);
}

const validateConvertBooking = [
  body('event_date')
    .trim()
    .isISO8601({ strict: true })
    .withMessage('Please enter a valid event date (YYYY-MM-DD).'),
  body('location')
    .trim()
    .isLength({ min: 2, max: 180 })
    .withMessage('Location must be between 2 and 180 characters.'),
  body('guests')
    .isInt({ min: 1, max: 10000 })
    .withMessage('Guests must be between 1 and 10,000.')
    .toInt(),
  body('total_amount')
    .isFloat({ gt: 0, max: 100000000 })
    .withMessage('Total amount is required and must be greater than ₹0.')
    .toFloat(),
  body('advance_amount')
    .optional({ values: 'falsy' })
    .isFloat({ min: 0, max: 100000000 })
    .withMessage('Advance amount must be ₹0 or greater.')
    .toFloat()
    .custom((adv, { req }) => {
      const total = Number(req.body.total_amount);
      if (!Number.isNaN(total) && Number(adv) > total) {
        throw new Error('Advance amount cannot exceed the total amount.');
      }
      return true;
    })
];

async function convertToBooking(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/enquiries');

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const msg = encodeURIComponent(errors.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/admin/enquiries/${id}?error=${msg}`);
  }

  const totalAmount = Number(req.body.total_amount);
  const advanceAmount = req.body.advance_amount === '' || req.body.advance_amount === undefined
    ? 0
    : Number(req.body.advance_amount);

  if (advanceAmount < 0 || advanceAmount > totalAmount) {
    return res.redirect(`/admin/enquiries/${id}?error=${encodeURIComponent('Advance must be between 0 and total amount.')}`);
  }

  try {
    const created = await enquiryModel.convertEnquiryToBooking(id, {
      eventDate: String(req.body.event_date).trim(),
      location: String(req.body.location).trim(),
      guests: Number(req.body.guests),
      totalAmount,
      advanceAmount
    });

    if (!created) {
      return res.status(404).render('admin/not-found', {
        pageTitle: 'Enquiry Not Found — VKS Catering Admin',
        message: `Enquiry #${id} was not found.`
      });
    }

    return res.redirect(`/admin/bookings/${created.bookingId}?created=1`);
  } catch (err) {
    if (err instanceof enquiryModel.DuplicateBookingError) {
      return res.redirect(`/admin/bookings/${err.existingBookingId}?duplicate=1`);
    }
    throw err;
  }
}

module.exports = {
  listEnquiries,
  viewEnquiry,
  validateEnquiryUpdate,
  updateEnquiry,
  validateConvertBooking,
  convertToBooking,
  ALLOWED_ENQUIRY_STATUSES
};
