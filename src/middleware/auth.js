'use strict';

const adminModel = require('../models/adminModel');
const reviewModel = require('../models/reviewModel');

const IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 60 minutes rolling idle timeout

/**
 * Allow only safe internal /admin paths for post-login redirect (no open redirects).
 * @param {string} target
 * @returns {string}
 */
function sanitizeAdminNextUrl(target) {
  if (typeof target !== 'string') return '/admin';
  const trimmed = target.trim();
  if (!trimmed.startsWith('/admin')) return '/admin';
  if (trimmed.startsWith('//') || trimmed.includes('\\') || /[\r\n]/.test(trimmed)) {
    return '/admin';
  }
  return trimmed;
}

/**
 * Prevent caching of all /admin pages.
 */
function adminNoCache(_req, res, next) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
}

/**
 * Require an authenticated admin session with 60-minute rolling idle timeout.
 */
async function requireAdmin(req, res, next) {
  try {
    const sessAdmin = req.session && req.session.admin;
    if (!sessAdmin || !sessAdmin.id) {
      if (req.originalUrl.startsWith('/api/')) {
        return res.status(401).json({ ok: false, message: 'Authentication required' });
      }
      const nextParam = encodeURIComponent(sanitizeAdminNextUrl(req.originalUrl));
      return res.redirect(`/admin/login?next=${nextParam}`);
    }

    const now = Date.now();
    const lastActive = Number(req.session.lastActivityAt || 0);
    if (!lastActive || now - lastActive > IDLE_TIMEOUT_MS) {
      return req.session.destroy(() => {
        res.clearCookie('vks.sid');
        res.redirect('/admin/login?expired=1');
      });
    }

    const [adminRecord, pendingReviewsCount] = await Promise.all([
      adminModel.findById(sessAdmin.id),
      reviewModel.getPendingCount()
    ]);
    if (!adminRecord) {
      return req.session.destroy(() => {
        res.clearCookie('vks.sid');
        res.redirect('/admin/login');
      });
    }

    req.session.lastActivityAt = now;
    res.locals.currentAdmin = {
      id: adminRecord.id,
      name: adminRecord.name,
      email: adminRecord.email,
      role: adminRecord.role
    };
    res.locals.pendingReviewsCount = pendingReviewsCount;
    res.locals.adminPath = req.path;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  requireAdmin,
  adminNoCache,
  sanitizeAdminNextUrl,
  IDLE_TIMEOUT_MS
};
