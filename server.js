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
    app.listen(config.port, () => {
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
