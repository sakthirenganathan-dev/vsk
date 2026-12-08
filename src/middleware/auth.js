'use strict';

/**
 * Require an authenticated admin session.
 */
function requireAdmin(req, res, next) {
  if (req.session && req.session.admin) {
    res.locals.currentAdmin = req.session.admin;
    return next();
  }
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(401).json({ ok: false, message: 'Authentication required' });
  }
  return res.redirect('/admin/login');
}

module.exports = { requireAdmin };
