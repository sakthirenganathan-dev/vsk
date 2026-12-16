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

const TARGET_COLUMNS = [
  { table: 'categories', column: 'name_ta', def: 'VARCHAR(160) NULL DEFAULT NULL AFTER name' },
  { table: 'menu_items', column: 'name_ta', def: 'VARCHAR(200) NULL DEFAULT NULL AFTER name' },
  { table: 'menu_items', column: 'description_ta', def: 'VARCHAR(600) NULL DEFAULT NULL AFTER description' },
  { table: 'packages', column: 'name_ta', def: 'VARCHAR(200) NULL DEFAULT NULL AFTER name' },
  { table: 'packages', column: 'description_ta', def: 'VARCHAR(600) NULL DEFAULT NULL AFTER description' },
  { table: 'packages', column: 'inclusions_ta', def: 'TEXT NULL DEFAULT NULL AFTER inclusions' },
  { table: 'gallery_images', column: 'caption_ta', def: 'VARCHAR(300) NULL DEFAULT NULL AFTER caption' },
  { table: 'faqs', column: 'question_ta', def: 'VARCHAR(400) NULL DEFAULT NULL AFTER question' },
  { table: 'faqs', column: 'answer_ta', def: 'TEXT NULL DEFAULT NULL AFTER answer' },
  { table: 'enquiries', column: 'lang', def: "VARCHAR(5) NOT NULL DEFAULT 'en' AFTER source" }
];

const DEFAULT_TAMIL_SETTINGS = [
  ['tagline_ta', 'சுவையான தருணங்கள், சிறப்பான உபசரிப்பு'],
  ['address_ta', '1, பட்டையம் தோட்டம், நெசவாளர் காலனி சாலை, ஒண்டிப்புதூர், கோயம்புத்தூர் - 641016.'],
  ['hours_ta', 'திங்கள் - ஞாயிறு: காலை 7:00 - இரவு 10:00']
];

/**
 * Idempotently add nullable Tamil translation columns and enquiries.lang, plus INSERT IGNORE defaults for settings.
 * Never drops data and never overwrites existing production rows.
 */
async function runBilingualColumnsMigration(externalConn = null) {
  const conn = externalConn || (await mysql.createConnection(buildMigrationConnOptions()));
  const dbName = config.db.database || 'vks_catering';
  const addedColumns = [];

  try {
    for (const spec of TARGET_COLUMNS) {
      const [existing] = await conn.execute(
        `SELECT COUNT(*) AS cnt
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [dbName, spec.table, spec.column]
      );
      if (Number((existing[0] && existing[0].cnt) || 0) === 0) {
        await conn.query(`ALTER TABLE \`${spec.table}\` ADD COLUMN \`${spec.column}\` ${spec.def}`);
        addedColumns.push(`${spec.table}.${spec.column}`);
      }
    }

    let insertedSettings = 0;
    for (const [k, v] of DEFAULT_TAMIL_SETTINGS) {
      const [res] = await conn.execute('INSERT IGNORE INTO settings (`key`, value) VALUES (?, ?)', [k, v]);
      if (res && res.affectedRows > 0) insertedSettings += 1;
    }

    return { addedColumns, insertedSettings };
  } finally {
    if (!externalConn) {
      await conn.end();
    }
  }
}

if (require.main === module) {
  runBilingualColumnsMigration()
    .then((stats) => {
      console.log('Migration 004_bilingual_tamil_columns completed:', stats);
    })
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}

module.exports = { runBilingualColumnsMigration };
