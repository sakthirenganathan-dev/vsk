'use strict';

const express = require('express');
const { requireAdmin, adminNoCache } = require('../middleware/auth');
const { adminLoginLimiter } = require('../middleware/rateLimiter');
const adminAuthController = require('../controllers/adminAuthController');
const adminDashboardController = require('../controllers/adminDashboardController');
const adminEnquiryController = require('../controllers/adminEnquiryController');
const adminBookingController = require('../controllers/adminBookingController');

const router = express.Router();

// Prevent caching on all /admin routes
router.use(adminNoCache);

// Public Admin Auth routes
router.get('/login', adminAuthController.renderLogin);
router.post('/login', adminLoginLimiter, adminAuthController.validateLogin, adminAuthController.handleLogin);
router.post('/logout', adminAuthController.handleLogout);

// All routes below require an active admin session
router.use(requireAdmin);

// Dashboard
router.get('/', adminDashboardController.renderDashboard);

// Account Password
router.get('/change-password', adminAuthController.renderChangePassword);
router.post('/change-password', adminAuthController.validateChangePassword, adminAuthController.handleChangePassword);

// Enquiries Management
router.get('/enquiries', adminEnquiryController.listEnquiries);
router.get('/enquiries/:id', adminEnquiryController.viewEnquiry);
router.post('/enquiries/:id/status', adminEnquiryController.validateEnquiryUpdate, adminEnquiryController.updateEnquiry);
router.post('/enquiries/:id/convert', adminEnquiryController.validateConvertBooking, adminEnquiryController.convertToBooking);

// Bookings Management
router.get('/bookings', adminBookingController.listBookings);
router.get('/bookings/:id', adminBookingController.viewBooking);
router.post('/bookings/:id', adminBookingController.validateBookingUpdate, adminBookingController.updateBooking);

module.exports = router;
