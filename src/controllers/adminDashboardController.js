'use strict';

const enquiryModel = require('../models/enquiryModel');
const { getTodayIstDateString } = require('./enquiryController');

function formatInr(amount) {
  return '₹' + Number(amount || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: Number(amount || 0) % 1 === 0 ? 0 : 2
  });
}

async function renderDashboard(req, res) {
  const todayIst = getTodayIstDateString();
  const [stats, recentEnquiries] = await Promise.all([
    enquiryModel.getDashboardStats(todayIst),
    enquiryModel.getRecentEnquiries(8)
  ]);

  res.render('admin/dashboard', {
    pageTitle: 'Dashboard — VKS Catering Admin',
    stats,
    recentEnquiries,
    formatInr
  });
}

module.exports = {
  renderDashboard,
  formatInr
};
