'use strict';

const { body, validationResult } = require('express-validator');
const bookingModel = require('../models/bookingModel');
const { formatInr } = require('./adminDashboardController');
const { setFlash } = require('../middleware/flash');

const ALLOWED_BOOKING_STATUSES = ['confirmed', 'completed', 'cancelled'];

async function listBookings(req, res) {
  const filters = {
    page: Math.max(1, parseInt(req.query.page, 10) || 1),
    q: typeof req.query.q === 'string' ? req.query.q.trim() : '',
    status: ALLOWED_BOOKING_STATUSES.includes(req.query.status) ? req.query.status : 'all',
    dateFrom: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date_from || '')) ? req.query.date_from : '',
    dateTo: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date_to || '')) ? req.query.date_to : ''
  };

  const result = await bookingModel.listBookings({
    page: filters.page,
    limit: 20,
    q: filters.q,
    status: filters.status,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo
  });

  res.render('admin/bookings', {
    pageTitle: 'Bookings — VKS Catering Admin',
    bookings: result.rows,
    sums: result.sums,
    pagination: {
      page: result.page,
      totalPages: result.totalPages,
      total: result.total,
      limit: result.limit
    },
    filters,
    statuses: ALLOWED_BOOKING_STATUSES,
    formatInr
  });
}

async function viewBooking(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) {
    return res.status(404).render('admin/not-found', {
      pageTitle: 'Booking Not Found — VKS Catering Admin',
      message: 'Invalid booking ID.'
    });
  }

  const booking = await bookingModel.getBookingById(id);
  if (!booking) {
    return res.status(404).render('admin/not-found', {
      pageTitle: 'Booking Not Found — VKS Catering Admin',
      message: `Booking #${id} was not found.`
    });
  }

  res.render('admin/booking-detail', {
    pageTitle: `Booking #${booking.id} — VKS Catering Admin`,
    booking,
    statuses: ALLOWED_BOOKING_STATUSES,
    formatInr
  });
}

const validateBookingUpdate = [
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
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^\d+(?:\.\d{1,2})?$/)
    .withMessage('Total amount must be a valid INR amount (at most 2 decimal places).')
    .custom((val) => {
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0 || n > 100000000) {
        throw new Error('Total amount must be ₹0 or greater.');
      }
      return true;
    })
    .toFloat(),
  body('advance_amount')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^\d+(?:\.\d{1,2})?$/)
    .withMessage('Advance amount must be a valid INR amount (at most 2 decimal places).')
    .isFloat({ min: 0, max: 100000000 })
    .withMessage('Advance amount must be ₹0 or greater.')
    .toFloat()
    .custom((adv, { req }) => {
      const rawTotal = req.body.total_amount;
      const total = rawTotal === undefined || rawTotal === null || String(rawTotal).trim() === ''
        ? 0
        : Number(rawTotal);
      if (!Number.isNaN(total) && Number(adv) > total) {
        throw new Error('Advance amount cannot exceed total amount.');
      }
      return true;
    }),
  body('status')
    .trim()
    .isIn(ALLOWED_BOOKING_STATUSES)
    .withMessage('Invalid booking status.')
];

async function updateBooking(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/bookings');

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    setFlash(req, 'error', errors.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/admin/bookings/${id}`);
  }

  const rawTotal = req.body.total_amount;
  const totalAmount = rawTotal === '' || rawTotal === undefined || rawTotal === null ? 0 : Number(rawTotal);
  const advanceAmount = req.body.advance_amount === '' || req.body.advance_amount === undefined || req.body.advance_amount === null
    ? 0
    : Number(req.body.advance_amount);

  if (advanceAmount < 0 || advanceAmount > totalAmount) {
    setFlash(req, 'error', 'Advance must be between 0 and total amount.');
    return res.redirect(`/admin/bookings/${id}`);
  }

  const updated = await bookingModel.updateBookingById(id, {
    eventDate: String(req.body.event_date).trim(),
    location: String(req.body.location).trim(),
    guests: Number(req.body.guests),
    totalAmount,
    advanceAmount,
    status: String(req.body.status).trim()
  });

  if (!updated || !updated.affectedRows) {
    setFlash(req, 'error', `Booking #${id} no longer exists.`);
    return res.redirect('/admin/bookings');
  }

  setFlash(req, 'success', 'Booking details updated and balance recomputed.');
  return res.redirect(`/admin/bookings/${id}`);
}

module.exports = {
  listBookings,
  viewBooking,
  validateBookingUpdate,
  updateBooking,
  ALLOWED_BOOKING_STATUSES
};
