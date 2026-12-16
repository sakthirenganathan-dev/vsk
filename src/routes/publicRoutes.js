'use strict';

const express = require('express');
const publicController = require('../controllers/publicController');

const router = express.Router();

router.get('/', publicController.renderHome);
router.get('/about', publicController.renderAbout);
router.get('/services', publicController.renderServices);
router.get('/menu', publicController.renderMenu);
router.get('/packages', publicController.renderPackages);
router.get('/gallery', publicController.renderGallery);
router.get('/reviews', publicController.renderReviews);
router.get('/quote', publicController.renderQuote);
router.get('/contact', publicController.renderContact);
router.get('/faq', publicController.renderFaq);
router.get('/privacy-policy', publicController.renderPrivacy);
router.get('/privacy', (_req, res) => res.redirect(301, res.locals.url('/privacy-policy')));
router.get('/terms', publicController.renderTerms);

module.exports = router;
