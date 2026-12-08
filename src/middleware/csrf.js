'use strict';

const { csrfSync } = require('csrf-sync');

const {
  invalidCsrfTokenError,
  csrfSynchronisedProtection,
  generateToken,
  isRequestValid
} = csrfSync({
  skipCsrfProtection: (req) => {
    // Multipart forms are parsed by multer first, then verified by verifyMultipartCsrf
    const ct = req.headers['content-type'] || '';
    return ct.toLowerCase().startsWith('multipart/form-data');
  },
  getTokenFromRequest: (req) => {
    if (req.body && typeof req.body._csrf === 'string') {
      return req.body._csrf;
    }
    const headerToken = req.headers['x-csrf-token'];
    if (typeof headerToken === 'string') {
      return headerToken;
    }
    if (req.query && typeof req.query._csrf === 'string') {
      return req.query._csrf;
    }
    return undefined;
  }
});

/**
 * Verify CSRF token after multer has parsed multipart/form-data fields.
 */
function verifyMultipartCsrf(req, _res, next) {
  if (!isRequestValid(req)) {
    return next(invalidCsrfTokenError);
  }
  return next();
}

/**
 * Expose CSRF token to all EJS templates via res.locals.csrfToken.
 */
function attachCsrfToken(req, res, next) {
  res.locals.csrfToken = generateToken(req);
  next();
}

module.exports = {
  invalidCsrfTokenError,
  csrfSynchronisedProtection,
  verifyMultipartCsrf,
  generateToken,
  isRequestValid,
  attachCsrfToken
};
