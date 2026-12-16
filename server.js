'use strict';

const path = require('path');
const express = require('express');
const compression = require('compression');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const helmet = require('helmet');

const { config, validateConfig } = require('./src/config/env');
const { pool } = require('./src/config/db');
const { ensureSeedAdmin } = require('./database/seedAdmin');
const { csrfSynchronisedProtection, attachCsrfToken } = require('./src/middleware/csrf');
const { flashMiddleware } = require('./src/middleware/flash');
const { i18nMiddleware } = require('./src/middleware/i18n');
const { loadSiteContext } = require('./src/middleware/settings');
const { LANGUAGE_LIST } = require('./src/config/i18n');
const { notFoundHandler, errorHandler } = require('./src/middleware/errorHandler');
const publicController = require('./src/controllers/publicController');
const publicRoutes = require('./src/routes/publicRoutes');
const enquiryRoutes = require('./src/routes/enquiryRoutes');
const adminRoutes = require('./src/routes/adminRoutes');

validateConfig();

const app = express();

// Trust proxy when behind Nginx/Cloudflare/reverse proxy (controlled by TRUST_PROXY env)
app.set('trust proxy', config.trustProxy);

// View engine setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'src', 'views'));

// Security headers with Helmet (strict local assets + Google Maps embed frame)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        frameSrc: ["'self'", 'https://www.google.com', 'https://maps.google.com'],
        connectSrc: ["'self'"],
        formAction: ["'self'"]
      }
    },
    crossOriginEmbedderPolicy: false
  })
);

// Enable gzip/brotli compression
app.use(compression());

// Lightweight Render health check (never leaks secrets or fails on session/CSRF)
app.get('/healthz', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  let dbOk = false;
  try {
    await pool.query('SELECT 1');
    dbOk = true;
  } catch (_) {
    dbOk = false;
  }
  return res.status(200).json({
    ok: true,
    db: dbOk ? 'up' : 'degraded'
  });
});

// Body parsers
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(express.json({ limit: '1mb' }));

// Static assets (Bootstrap 5.3, Bootstrap Icons, local fonts, CSS/JS, WebP images & uploads)
app.use(express.static(path.join(__dirname, 'public'), { maxAge: config.isProd ? '7d' : 0 }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  index: false,
  dotfiles: 'ignore',
  maxAge: config.isProd ? '7d' : 0,
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
  }
}));

// Graceful ephemeral-disk fallback for UUID WebP uploads missing after container redeploy
const UPLOAD_FALLBACK_MAP = {
  menu: path.join(__dirname, 'public', 'images', 'dish-veg-meals.webp'),
  packages: path.join(__dirname, 'public', 'images', 'pkg-wedding.webp'),
  gallery: path.join(__dirname, 'public', 'images', 'gallery-wedding.webp')
};
app.use('/uploads', (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }
  const match = String(req.path || '').match(/^\/(menu|packages|gallery)\/[0-9a-f-]{8,64}\.webp$/i);
  if (!match) {
    return next();
  }
  const fallbackFile = UPLOAD_FALLBACK_MAP[match[1].toLowerCase()];
  if (!fallbackFile) {
    return next();
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  return res.sendFile(fallbackFile);
});

// Session store backed by MySQL
const sessionStore = new MySQLStore(
  {
    createDatabaseTable: true,
    clearExpired: true,
    checkExpirationInterval: 15 * 60 * 1000,
    expiration: 24 * 60 * 60 * 1000
  },
  pool
);

pool.on('error', (err) => {
  console.error('[MySQL Pool Error]', err && err.message ? err.message : err);
});

sessionStore.on('error', (err) => {
  console.error('[Session Store Error]', err && err.message ? err.message : err);
});

app.use(
  session({
    name: 'vks.sid',
    secret: config.sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProd,
      maxAge: 60 * 60 * 1000
    }
  })
);

// CSRF protection, flash messages & template token exposure
app.use(csrfSynchronisedProtection);
app.use(attachCsrfToken);
app.use(flashMiddleware);

// Language detection, translation helper & localized URL helper
app.use(i18nMiddleware);

// Load DB site settings & social links for all views
app.use(loadSiteContext);

// Unprefixed SEO, API, and Admin routes
app.get('/sitemap.xml', publicController.renderSitemap);
app.get('/robots.txt', publicController.renderRobots);
app.use('/api', enquiryRoutes);
app.use('/admin', adminRoutes);

// Mount public routes at '/' (default) and every configured language prefix (e.g. '/ta')
for (const langConfig of LANGUAGE_LIST) {
  app.use(langConfig.prefix || '/', publicRoutes);
}

// 404 and global error handlers
app.use(notFoundHandler);
app.use(errorHandler);

async function startServer() {
  try {
    await pool.query('SELECT 1');
    const seedRes = await ensureSeedAdmin();
    if (seedRes.created) {
      console.log(`Initial admin seeded: ${seedRes.email}`);
    }
    app.listen(config.port, '0.0.0.0', () => {
      console.log(`VKS Catering server running at ${config.baseUrl} (${config.nodeEnv})`);
    });
  } catch (err) {
    console.error('Failed to start VKS Catering server:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;
