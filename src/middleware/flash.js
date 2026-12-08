'use strict';

function setFlash(req, type, message) {
  if (!req.session) return;
  req.session.flash = { type, message };
}

function flashMiddleware(req, res, next) {
  const flash = (req.session && req.session.flash) || null;
  if (req.session && req.session.flash) {
    delete req.session.flash;
  }
  res.locals.flash = flash;
  next();
}

module.exports = {
  setFlash,
  flashMiddleware
};
