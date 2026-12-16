'use strict';

const mysql = require('mysql2/promise');
const { config } = require('../../src/config/env');

function buildMigrationConnOptions() {
  const opts = {
    host: config.db.host,
    port: config.db.port,
    user: process.env.MYSQL_ADMIN_USER || config.db.user,
    password: process.env.MYSQL_ADMIN_PASSWORD || config.db.password,
    database: config.db.database,
    charset: 'utf8mb4'
  };
  if (config.db.ssl) {
    opts.ssl = { rejectUnauthorized: config.db.sslRejectUnauthorized };
    if (config.db.sslCa) opts.ssl.ca = config.db.sslCa;
  }
  if (config.db.allowPublicKeyRetrieval) {
    opts.allowPublicKeyRetrieval = true;
  }
  return opts;
}

/**
 * Idempotent migration making legacy public pricing columns nullable/default NULL:
 * - menu_items.price
 * - packages.price_per_head
 * - enquiries.estimated_total
 * - enquiry_items.unit_price
 * Preserves all existing historical rows without dropping columns or overwriting data.
 */
async function runNullablePricingMigration(externalConn = null) {
  const conn = externalConn || (await mysql.createConnection(buildMigrationConnOptions()));
  const dbName = config.db.database;

  const targets = [
    { table: 'menu_items', column: 'price', def: 'DECIMAL(10, 2) NULL DEFAULT NULL' },
    { table: 'packages', column: 'price_per_head', def: 'DECIMAL(10, 2) NULL DEFAULT NULL' },
    { table: 'enquiries', column: 'estimated_total', def: 'DECIMAL(12, 2) NULL DEFAULT NULL' },
    { table: 'enquiry_items', column: 'unit_price', def: 'DECIMAL(10, 2) NULL DEFAULT NULL' }
  ];

  const modified = [];

  try {
    for (const target of targets) {
      const [rows] = await conn.execute(
        `SELECT IS_NULLABLE, COLUMN_DEFAULT
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
         LIMIT 1`,
        [dbName, target.table, target.column]
      );

      if (rows.length === 0) continue;
      const col = rows[0];
      if (col.IS_NULLABLE !== 'YES' || col.COLUMN_DEFAULT !== null) {
        await conn.query(`ALTER TABLE \`${target.table}\` MODIFY COLUMN \`${target.column}\` ${target.def}`);
        modified.push(`${target.table}.${target.column}`);
      }
    }

    return { modified };
  } finally {
    if (!externalConn) {
      await conn.end();
    }
  }
}

if (require.main === module) {
  runNullablePricingMigration()
    .then((res) => {
      console.log('Nullable pricing migration complete:', res);
    })
    .catch((err) => {
      console.error('Nullable pricing migration failed:', err.message);
      process.exit(1);
    });
}

module.exports = { runNullablePricingMigration };
