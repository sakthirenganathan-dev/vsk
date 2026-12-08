'use strict';

const reviewModel = require('../models/reviewModel');
const { setFlash } = require('../middleware/flash');

const ALLOWED_TABS = ['pending', 'approved', 'hidden'];

async function listReviews(req, res) {
  const activeTab = ALLOWED_TABS.includes(req.query.status) ? req.query.status : 'pending';
  const [counts, reviews] = await Promise.all([
    reviewModel.getReviewCountsByStatus(),
    reviewModel.listReviewsByStatus(activeTab)
  ]);

  res.render('admin/reviews', {
    pageTitle: 'Customer Reviews — VKS Catering Admin',
    activeTab,
    counts,
    reviews
  });
}

async function approveReview(req, res) {
  const id = parseInt(req.params.id, 10);
  const returnTab = ALLOWED_TABS.includes(req.body.returnTab) ? req.body.returnTab : 'pending';
  const ok = await reviewModel.updateReviewStatus(id, 'approved');
  setFlash(req, ok ? 'success' : 'error', ok ? 'Review approved and now visible publicly.' : 'Review not found.');
  return res.redirect(`/admin/reviews?status=${returnTab}`);
}

async function hideReview(req, res) {
  const id = parseInt(req.params.id, 10);
  const returnTab = ALLOWED_TABS.includes(req.body.returnTab) ? req.body.returnTab : 'approved';
  const ok = await reviewModel.updateReviewStatus(id, 'hidden');
  setFlash(req, ok ? 'success' : 'error', ok ? 'Review hidden from public pages.' : 'Review not found.');
  return res.redirect(`/admin/reviews?status=${returnTab}`);
}

async function deleteReview(req, res) {
  const id = parseInt(req.params.id, 10);
  const returnTab = ALLOWED_TABS.includes(req.body.returnTab) ? req.body.returnTab : 'pending';
  const ok = await reviewModel.deleteReview(id);
  setFlash(req, ok ? 'success' : 'error', ok ? 'Review deleted permanently.' : 'Review not found.');
  return res.redirect(`/admin/reviews?status=${returnTab}`);
}

module.exports = {
  listReviews,
  approveReview,
  hideReview,
  deleteReview
};
