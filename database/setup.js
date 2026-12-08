'use strict';

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { config } = require('../src/config/env');
const { ensureSeedAdmin } = require('./seedAdmin');
const { pool } = require('../src/config/db');

/**
 * Apply schema.sql and seed.sql using DB credentials (or MYSQL_ADMIN_USER/PASSWORD if creating DB/user).
 */
async function runSetup() {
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

  const conn = await mysql.createConnection(connOptions);

  try {
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    const seedSql = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8');

    await conn.query(schemaSql);
    console.log('Applied database/schema.sql');

    await conn.query(seedSql);
    console.log('Applied database/seed.sql');
  } finally {
    await conn.end();
  }

  const adminRes = await ensureSeedAdmin();
  console.log('Admin seed:', adminRes);
}

if (require.main === module) {
  runSetup()
    .then(async () => {
      await pool.end();
      console.log('Database setup complete.');
    })
    .catch(async (err) => {
      console.error('Database setup failed:', err.message);
      try { await pool.end(); } catch (_) {}
      process.exit(1);
    });
}

module.exports = { runSetup };
