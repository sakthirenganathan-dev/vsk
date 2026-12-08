'use strict';

const bcrypt = require('bcrypt');
const { body, validationResult } = require('express-validator');
const adminModel = require('../models/adminModel');
const { sanitizeAdminNextUrl } = require('../middleware/auth');
const { generateToken } = require('../middleware/csrf');

// Precomputed dummy hash for constant-time rejection when email does not exist
const DUMMY_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu6U3dN7Y5iR0rY1nI7R8j9gB8i9tQ6eG';

function renderLogin(req, res) {
  if (req.session && req.session.admin && req.session.admin.id) {
    return res.redirect(sanitizeAdminNextUrl(req.query.next));
  }
  const expiredNotice = req.query.expired === '1'
    ? 'Your session timed out due to inactivity. Please log in again.'
    : null;

  return res.render('admin/login', {
    pageTitle: 'Admin Login — VKS Catering',
    error: expiredNotice,
    email: '',
    nextUrl: sanitizeAdminNextUrl(req.query.next)
  });
}

const validateLogin = [
  body('email').trim().isEmail().withMessage('Invalid email or password.'),
  body('password').isString().notEmpty().withMessage('Invalid email or password.')
];

async function handleLogin(req, res, next) {
  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  const password = String((req.body && req.body.password) || '');
  const nextUrl = sanitizeAdminNextUrl((req.body && req.body.next) || (req.query && req.query.next));

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(401).render('admin/login', {
      pageTitle: 'Admin Login — VKS Catering',
      error: 'Invalid email or password.',
      email,
      nextUrl
    });
  }

  const admin = await adminModel.findByEmail(email);
  const hashToCheck = admin ? admin.password_hash : DUMMY_HASH;
  const match = await bcrypt.compare(password, hashToCheck);

  if (!admin || !match) {
    return res.status(401).render('admin/login', {
      pageTitle: 'Admin Login — VKS Catering',
      error: 'Invalid email or password.',
      email,
      nextUrl
    });
  }

  await adminModel.updateLastLogin(admin.id);

  // Regenerate session ID to prevent session fixation; store only id & role
  return req.session.regenerate((regenErr) => {
    if (regenErr) return next(regenErr);
    req.session.admin = { id: admin.id, role: admin.role };
    req.session.lastActivityAt = Date.now();
    generateToken(req, true);
    return req.session.save((saveErr) => {
      if (saveErr) return next(saveErr);
      return res.redirect(nextUrl);
    });
  });
}

function handleLogout(req, res) {
  req.session.destroy(() => {
    res.clearCookie('vks.sid');
    res.redirect('/admin/login');
  });
}

function renderChangePassword(req, res) {
  res.render('admin/change-password', {
    pageTitle: 'Change Password — VKS Catering Admin',
    error: null,
    success: null
  });
}

const validateChangePassword = [
  body('current_password').isString().notEmpty().withMessage('Current password is required.'),
  body('new_password')
    .isString()
    .isLength({ min: 10, max: 128 })
    .withMessage('New password must be at least 10 characters long.'),
  body('confirm_password')
    .isString()
    .custom((val, { req }) => {
      if (val !== req.body.new_password) {
        throw new Error('New password and confirmation do not match.');
      }
      return true;
    })
];

async function handleChangePassword(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).render('admin/change-password', {
      pageTitle: 'Change Password — VKS Catering Admin',
      error: errors.array({ onlyFirstError: true })[0].msg,
      success: null
    });
  }

  const admin = await adminModel.findById(req.session.admin.id);
  if (!admin) {
    return res.redirect('/admin/login');
  }

  const currentValid = await bcrypt.compare(String(req.body.current_password), admin.password_hash);
  if (!currentValid) {
    return res.status(400).render('admin/change-password', {
      pageTitle: 'Change Password — VKS Catering Admin',
      error: 'Current password is incorrect.',
      success: null
    });
  }

  const newHash = await bcrypt.hash(String(req.body.new_password), 12);
  await adminModel.updatePasswordHash(admin.id, newHash);

  // Regenerate current session, preserve admin login, and revoke all other sessions for this admin
  return req.session.regenerate((regenErr) => {
    if (regenErr) return next(regenErr);
    req.session.admin = { id: admin.id, role: admin.role };
    req.session.lastActivityAt = Date.now();
    const nextCsrf = generateToken(req, true);
    res.locals.csrfToken = nextCsrf;

    return req.session.save(async (saveErr) => {
      if (saveErr) return next(saveErr);
      try {
        await adminModel.deleteOtherAdminSessions(admin.id, req.sessionID);
      } catch (cleanupErr) {
        return next(cleanupErr);
      }
      return res.render('admin/change-password', {
        pageTitle: 'Change Password — VKS Catering Admin',
        error: null,
        success: 'Your password has been updated and all other active sessions have been signed out.'
      });
    });
  });
}

module.exports = {
  renderLogin,
  validateLogin,
  handleLogin,
  handleLogout,
  renderChangePassword,
  validateChangePassword,
  handleChangePassword
};
