'use strict';

const mysql = require('mysql2/promise');
const { config } = require('./env');

function buildDbOptions(base = {}) {
  const opts = {
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    charset: 'utf8mb4',
    timezone: '+05:30',
    dateStrings: ['DATE'],
    ...base
  };

  if (config.db.ssl) {
    opts.ssl = { rejectUnauthorized: config.db.sslRejectUnauthorized };
    if (config.db.sslCa) {
      opts.ssl.ca = config.db.sslCa;
    }
  }
  if (config.db.allowPublicKeyRetrieval) {
    opts.allowPublicKeyRetrieval = true;
  }
  return opts;
}

const pool = mysql.createPool(
  buildDbOptions({
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  })
);

/**
 * Execute a parameterised SQL query and return rows.
 * @param {string} sql
 * @param {Array} params
 */
async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

/**
 * Execute an async callback inside a MySQL transaction.
 * @param {(conn: import('mysql2/promise').PoolConnection) => Promise<any>} fn
 */
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch (_) {
      // Preserve the original failure when connection/rollback fails
    }
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  pool,
  query,
  withTransaction,
  buildDbOptions
};
