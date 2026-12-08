'use strict';

const express = require('express');
const { requireAdmin, adminNoCache } = require('../middleware/auth');
const { adminLoginLimiter } = require('../middleware/rateLimiter');
const { parseSingleImage, parseMultipleImages } = require('../middleware/upload');
const { verifyMultipartCsrf } = require('../middleware/csrf');
const adminAuthController = require('../controllers/adminAuthController');
const adminDashboardController = require('../controllers/adminDashboardController');
const adminEnquiryController = require('../controllers/adminEnquiryController');
const adminBookingController = require('../controllers/adminBookingController');
const adminCategoryController = require('../controllers/adminCategoryController');
const adminMenuController = require('../controllers/adminMenuController');
const adminPackageController = require('../controllers/adminPackageController');
const adminGalleryController = require('../controllers/adminGalleryController');
const adminReviewController = require('../controllers/adminReviewController');
const adminFaqController = require('../controllers/adminFaqController');
const adminSettingsController = require('../controllers/adminSettingsController');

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
router.post('/change-password', adminLoginLimiter, adminAuthController.validateChangePassword, adminAuthController.handleChangePassword);

// Enquiries Management
router.get('/enquiries', adminEnquiryController.listEnquiries);
router.get('/enquiries/:id', adminEnquiryController.viewEnquiry);
router.post('/enquiries/:id/status', adminEnquiryController.validateEnquiryUpdate, adminEnquiryController.updateEnquiry);
router.post('/enquiries/:id/convert', adminEnquiryController.validateConvertBooking, adminEnquiryController.convertToBooking);

// Bookings Management
router.get('/bookings', adminBookingController.listBookings);
router.get('/bookings/:id', adminBookingController.viewBooking);
router.post('/bookings/:id', adminBookingController.validateBookingUpdate, adminBookingController.updateBooking);

// Categories CRUD
router.get('/categories', adminCategoryController.listCategories);
router.post('/categories', adminCategoryController.validateCategory, adminCategoryController.createCategory);
router.post('/categories/:id', adminCategoryController.validateCategory, adminCategoryController.updateCategory);
router.post('/categories/:id/delete', adminCategoryController.deleteCategory);

// Menu Items CRUD (multipart upload -> verify CSRF -> validate -> sharp WebP)
router.get('/menu', adminMenuController.listMenu);
router.get('/menu/new', adminMenuController.renderAddForm);
router.post(
  '/menu',
  parseSingleImage('image'),
  verifyMultipartCsrf,
  adminMenuController.validateMenuItem,
  adminMenuController.createMenu
);
router.get('/menu/:id/edit', adminMenuController.renderEditForm);
router.post(
  '/menu/:id',
  parseSingleImage('image'),
  verifyMultipartCsrf,
  adminMenuController.validateMenuItem,
  adminMenuController.updateMenu
);
router.post('/menu/:id/toggle', adminMenuController.toggleStatus);
router.post('/menu/:id/delete', adminMenuController.deleteOrArchive);
router.post('/menu/:id/restore', adminMenuController.restoreItem);

// Packages CRUD (multipart upload -> verify CSRF -> validate -> sharp WebP)
router.get('/packages', adminPackageController.listPackages);
router.get('/packages/new', adminPackageController.renderAddForm);
router.post(
  '/packages',
  parseSingleImage('image'),
  verifyMultipartCsrf,
  adminPackageController.validatePackage,
  adminPackageController.createPackage
);
router.get('/packages/:id/edit', adminPackageController.renderEditForm);
router.post(
  '/packages/:id',
  parseSingleImage('image'),
  verifyMultipartCsrf,
  adminPackageController.validatePackage,
  adminPackageController.updatePackage
);
router.post('/packages/:id/toggle', adminPackageController.togglePackage);
router.post('/packages/:id/delete', adminPackageController.deletePackage);

// Gallery CRUD (multi-upload up to 10 images + single edit/delete)
router.get('/gallery', adminGalleryController.listGallery);
router.post(
  '/gallery/upload',
  parseMultipleImages('images', 10),
  verifyMultipartCsrf,
  adminGalleryController.validateGalleryMeta,
  adminGalleryController.uploadGalleryImages
);
router.post(
  '/gallery/:id',
  parseSingleImage('image'),
  verifyMultipartCsrf,
  adminGalleryController.validateGalleryMeta,
  adminGalleryController.updateGalleryItem
);
router.post('/gallery/:id/delete', adminGalleryController.deleteGalleryItem);

// Reviews Moderation
router.get('/reviews', adminReviewController.listReviews);
router.post('/reviews/:id/approve', adminReviewController.approveReview);
router.post('/reviews/:id/hide', adminReviewController.hideReview);
router.post('/reviews/:id/delete', adminReviewController.deleteReview);

// FAQs CRUD
router.get('/faqs', adminFaqController.listFaqs);
router.post('/faqs', adminFaqController.validateFaq, adminFaqController.createFaq);
router.post('/faqs/:id', adminFaqController.validateFaq, adminFaqController.updateFaq);
router.post('/faqs/:id/toggle', adminFaqController.toggleFaq);
router.post('/faqs/:id/delete', adminFaqController.deleteFaq);

// Social Media & Site Settings
router.get('/settings', adminSettingsController.renderSettings);
router.post('/settings', adminSettingsController.validateSettings, adminSettingsController.updateSettings);

module.exports = router;
