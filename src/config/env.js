'use strict';

const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

/**
 * Parse TRUST_PROXY from env:
 * supports 'true', 'false', or numeric hop count (e.g. '1').
 */
function parseTrustProxy(val) {
  if (!val || val === 'false' || val === '0') return false;
  if (val === 'true') return true;
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : false;
}

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 3000,
  baseUrl: (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    database: process.env.DB_NAME || 'vks_catering',
    user: process.env.DB_USER || '',
    password: process.env.DB_PASSWORD || '',
    ssl: process.env.DB_SSL === 'true',
    sslRejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
    allowPublicKeyRetrieval:
      process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' &&
      process.env.NODE_ENV !== 'production'
        ? true
        : process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true'
  },
  sessionSecret: process.env.SESSION_SECRET || '',
  adminSeed: {
    name: process.env.ADMIN_NAME || 'VKS Owner',
    email: process.env.ADMIN_EMAIL || '',
    password: process.env.ADMIN_PASSWORD || ''
  }
};

function validateConfig() {
  const missing = [];
  if (!config.db.user) missing.push('DB_USER');
  if (!config.db.password) missing.push('DB_PASSWORD');
  if (!config.sessionSecret || config.sessionSecret.length < 24) {
    missing.push('SESSION_SECRET (min 24 chars)');
  }
  if (missing.length > 0) {
    throw new Error(`Missing or invalid required environment variables: ${missing.join(', ')}`);
  }
}

module.exports = { config, validateConfig };
