'use strict';

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { config } = require('../src/config/env');
const { runMigrations } = require('./migrations/001_customers_unique_and_enquiry_package_fk');
const { runNullablePricingMigration } = require('./migrations/003_nullable_pricing_columns');
const { runBilingualColumnsMigration } = require('./migrations/004_bilingual_tamil_columns');

function buildDbSetupConnectionOptions() {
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
  if (config.db.ssl) {
    connOptions.ssl = { rejectUnauthorized: config.db.sslRejectUnauthorized };
  }
  if (config.db.allowPublicKeyRetrieval) {
    connOptions.allowPublicKeyRetrieval = true;
  }
  return connOptions;
}

/**
 * Create database and tables using CREATE TABLE IF NOT EXISTS (safe in all environments).
 */
async function runSchema() {
  const conn = await mysql.createConnection(buildDbSetupConnectionOptions());
  try {
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await conn.query(schemaSql);
    console.log('Applied database/schema.sql');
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

module.exports = { runSchema, buildDbSetupConnectionOptions };
