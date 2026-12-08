'use strict';

const { csrfSync } = require('csrf-sync');

const {
  invalidCsrfTokenError,
  csrfSynchronisedProtection,
  generateToken
} = csrfSync({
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
 * Expose CSRF token to all EJS templates via res.locals.csrfToken.
 */
function attachCsrfToken(req, res, next) {
  res.locals.csrfToken = generateToken(req);
  next();
}

module.exports = {
  invalidCsrfTokenError,
  csrfSynchronisedProtection,
  generateToken,
  attachCsrfToken
};
