'use strict';

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { config } = require('../src/config/env');
const { runMigrations } = require('./migrations/001_customers_unique_and_enquiry_package_fk');
const { runNullablePricingMigration } = require('./migrations/003_nullable_pricing_columns');
const { runBilingualColumnsMigration } = require('./migrations/004_bilingual_tamil_columns');

function sanitizeDbIdentifier(rawName) {
  const candidate = String(rawName || 'vks_catering').trim();
  if (!/^[a-zA-Z0-9_]+$/.test(candidate)) {
    throw new Error(`Unsafe DB_NAME "${candidate}". Use only letters, numbers, and underscores.`);
  }
  return candidate;
}

function buildDbSetupConnectionOptions({ withDatabase = false } = {}) {
  const adminUser = process.env.MYSQL_ADMIN_USER || config.db.user;
  const adminPassword = process.env.MYSQL_ADMIN_PASSWORD || config.db.password;

  const connOptions = {
    host: config.db.host,
    port: config.db.port,
    user: adminUser,
    password: adminPassword,
    multipleStatements: true,
    charset: 'utf8mb4'
  };
  if (withDatabase) {
    connOptions.database = sanitizeDbIdentifier(config.db.database);
  }
  if (config.db.ssl) {
    connOptions.ssl = { rejectUnauthorized: config.db.sslRejectUnauthorized };
    if (config.db.sslCa) connOptions.ssl.ca = config.db.sslCa;
  }
  if (config.db.allowPublicKeyRetrieval) {
    connOptions.allowPublicKeyRetrieval = true;
  }
  return connOptions;
}

/**
 * Create database (when absent & permitted) and tables using CREATE TABLE IF NOT EXISTS (safe in all environments).
 * Supports both local `vks_catering` and managed Cloud MySQL databases (e.g. `defaultdb` on Aiven).
 */
async function runSchema() {
  const dbName = sanitizeDbIdentifier(config.db.database);
  let conn;
  try {
    conn = await mysql.createConnection(buildDbSetupConnectionOptions({ withDatabase: true }));
  } catch (err) {
    if (err && err.code === 'ER_BAD_DB_ERROR') {
      conn = await mysql.createConnection(buildDbSetupConnectionOptions({ withDatabase: false }));
      await conn.query(
        `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; USE \`${dbName}\`;`
      );
    } else {
      throw err;
    }
  }

  try {
    let schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    // Strip hardcoded database creation/USE so managed cloud DB names like `defaultdb` work cleanly
    schemaSql = schemaSql
      .replace(/CREATE\s+DATABASE\s+IF\s+NOT\s+EXISTS\s+vks_catering[\s\S]*?;\s*/i, '')
      .replace(/USE\s+vks_catering\s*;\s*/i, '');
    await conn.query(schemaSql);
    console.log(`Applied database/schema.sql to schema "${dbName}"`);
  } finally {
    await conn.end();
  }

  const migStats = await runMigrations();
  const pricingMigStats = await runNullablePricingMigration();
  const bilingualMigStats = await runBilingualColumnsMigration();
  console.log('Applied migrations:', {
    ...migStats,
    pricingNullable: pricingMigStats.modified,
    bilingualAdded: bilingualMigStats.addedColumns
  });
}

if (require.main === module) {
  runSchema()
    .then(() => {
      console.log('Database schema ready.');
    })
    .catch((err) => {
      console.error('Database schema setup failed:', err.message);
      process.exit(1);
    });
}

module.exports = { runSchema, buildDbSetupConnectionOptions, sanitizeDbIdentifier };
