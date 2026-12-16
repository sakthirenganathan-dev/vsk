'use strict';

const net = require('net');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const NAMED_SUBNETS = new Set(['loopback', 'linklocal', 'uniquelocal']);

function isValidIpOrCidr(token) {
  if (NAMED_SUBNETS.has(token.toLowerCase())) return true;
  const slashIdx = token.indexOf('/');
  if (slashIdx === -1) {
    return net.isIP(token) !== 0;
  }
  const ip = token.slice(0, slashIdx);
  const prefixStr = token.slice(slashIdx + 1);
  const ipVersion = net.isIP(ip);
  if (!ipVersion || !/^\d+$/.test(prefixStr)) return false;
  const prefix = Number(prefixStr);
  const maxPrefix = ipVersion === 4 ? 32 : 128;
  return prefix >= 0 && prefix <= maxPrefix;
}

/**
 * Parse TRUST_PROXY strictly from env:
 * accepts 'false', '0', non-negative integer hop count (e.g. '1' for one Nginx),
 * or comma-separated specific IPs/CIDRs/named subnets. Rejects 'true' and arbitrary strings.
 */
function parseTrustProxy(val) {
  if (val === undefined || val === null) return false;
  const raw = String(val).trim();
  if (!raw || raw.toLowerCase() === 'false' || raw === '0') return false;

  if (raw.toLowerCase() === 'true') {
    throw new Error(
      'Invalid TRUST_PROXY="true": boolean true triggers express-rate-limit validation errors. Use an integer hop count (0 or 1 for one Nginx) or a comma-separated IP/subnet list.'
    );
  }

  if (/^\d+$/.test(raw)) {
    const hops = Number(raw);
    return hops > 0 ? hops : false;
  }

  const tokens = raw.split(',').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0 || !tokens.every(isValidIpOrCidr)) {
    throw new Error(
      `Invalid TRUST_PROXY="${raw}". Expected 0, false, a positive integer hop count (e.g. 1), or a comma-separated IP/CIDR list.`
    );
  }

  return tokens.length === 1 ? tokens[0] : tokens;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';
const rawBaseUrl = (process.env.BASE_URL || process.env.SITE_URL || '').trim();

const config = {
  nodeEnv,
  isProd,
  port: Number(process.env.PORT) || 3000,
  rawBaseUrl,
  baseUrl: (rawBaseUrl || 'http://localhost:3000').replace(/\/+$/, ''),
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  db: {
    host: (process.env.DB_HOST || '127.0.0.1').trim(),
    port: Number(String(process.env.DB_PORT || '').trim()) || 3306,
    database: (process.env.DB_NAME || 'vks_catering').trim(),
    user: (process.env.DB_USER || '').trim(),
    password: process.env.DB_PASSWORD || '',
    ssl: process.env.DB_SSL === 'true',
    sslRejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
    sslCa: process.env.DB_SSL_CA ? String(process.env.DB_SSL_CA).replace(/\\n/g, '\n') : '',
    allowPublicKeyRetrieval: isProd
      ? false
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
  parseTrustProxy(process.env.TRUST_PROXY);
  const missing = [];
  if (!config.db.user) missing.push('DB_USER');
  if (!config.db.password) missing.push('DB_PASSWORD');
  if (!config.sessionSecret || config.sessionSecret.length < 24) {
    missing.push('SESSION_SECRET (min 24 chars)');
  }
  if (config.isProd && !config.rawBaseUrl) {
    missing.push('BASE_URL (or SITE_URL)');
  }
  if (missing.length > 0) {
    throw new Error(`Missing or invalid required environment variables: ${missing.join(', ')}`);
  }
}

module.exports = { config, validateConfig, parseTrustProxy };
