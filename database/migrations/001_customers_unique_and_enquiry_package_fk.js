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
 * Idempotent migration for existing databases:
 * 1) Deduplicate customers by phone (keeping oldest row, repointing enquiries & bookings),
 *    then enforce UNIQUE KEY uq_customers_phone (phone).
 * 2) Add nullable enquiries.package_id FK (ON DELETE RESTRICT, ON UPDATE CASCADE) and backfill
 *    existing rows matching "[Package: <name>]...".
 */
async function runMigrations(externalConn = null) {
  const conn = externalConn || (await mysql.createConnection(buildMigrationConnOptions()));
  const dbName = config.db.database;
  const stats = {
    dedupedPhones: 0,
    deletedDuplicateCustomers: 0,
    addedUniquePhoneIndex: false,
    addedPackageIdColumn: false,
    backfilledEnquiries: 0
  };

  try {
    // 1. Check whether customers.phone already has a UNIQUE index
    const [uniqRows] = await conn.execute(
      `SELECT COUNT(*) AS cnt
       FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'customers' AND COLUMN_NAME = 'phone' AND NON_UNIQUE = 0`,
      [dbName]
    );

    if (Number(uniqRows[0].cnt) === 0) {
      await conn.beginTransaction();
      try {
        const [dupPhones] = await conn.execute(
          `SELECT phone, MIN(id) AS keep_id
           FROM customers
           GROUP BY phone
           HAVING COUNT(*) > 1`
        );

        for (const group of dupPhones) {
          const keepId = Number(group.keep_id);
          const [dups] = await conn.execute(
            'SELECT id, email FROM customers WHERE phone = ? AND id <> ? ORDER BY id ASC',
            [group.phone, keepId]
          );
          if (dups.length === 0) continue;

          const dupIds = dups.map((r) => Number(r.id));
          const ph = dupIds.map(() => '?').join(', ');

          // Preserve non-null email onto oldest row if oldest lacks one
          const fallbackEmail = dups.map((r) => r.email).find(Boolean);
          if (fallbackEmail) {
            await conn.execute(
              'UPDATE customers SET email = COALESCE(email, ?) WHERE id = ?',
              [fallbackEmail, keepId]
            );
          }

          await conn.execute(
            `UPDATE enquiries SET customer_id = ? WHERE customer_id IN (${ph})`,
            [keepId, ...dupIds]
          );
          await conn.execute(
            `UPDATE bookings SET customer_id = ? WHERE customer_id IN (${ph})`,
            [keepId, ...dupIds]
          );
          await conn.execute(
            `DELETE FROM customers WHERE id IN (${ph})`,
            dupIds
          );

          stats.dedupedPhones += 1;
          stats.deletedDuplicateCustomers += dupIds.length;
        }
        await conn.commit();
      } catch (txErr) {
        try { await conn.rollback(); } catch (_) {}
        throw txErr;
      }

      const [oldIdx] = await conn.execute(
        `SELECT INDEX_NAME
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'customers' AND INDEX_NAME = 'idx_customers_phone'`,
        [dbName]
      );
      if (oldIdx.length > 0) {
        await conn.query('ALTER TABLE customers DROP INDEX idx_customers_phone');
      }
      await conn.query('ALTER TABLE customers ADD UNIQUE KEY uq_customers_phone (phone)');
      stats.addedUniquePhoneIndex = true;
    }

    // 2. Check whether enquiries.package_id exists
    const [colRows] = await conn.execute(
      `SELECT COUNT(*) AS cnt
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'enquiries' AND COLUMN_NAME = 'package_id'`,
      [dbName]
    );

    if (Number(colRows[0].cnt) === 0) {
      await conn.query('ALTER TABLE enquiries ADD COLUMN package_id INT UNSIGNED NULL AFTER customer_id');
      await conn.query('ALTER TABLE enquiries ADD INDEX idx_enquiries_package (package_id)');
      await conn.query(
        `ALTER TABLE enquiries
         ADD CONSTRAINT fk_enquiries_package
           FOREIGN KEY (package_id) REFERENCES packages (id)
           ON UPDATE CASCADE
           ON DELETE RESTRICT`
      );
      stats.addedPackageIdColumn = true;
    }

    // 3. Backfill enquiries.package_id for existing rows matching "[Package: <name>]..."
    const [packages] = await conn.execute('SELECT id, name FROM packages ORDER BY LENGTH(name) DESC, id ASC');
    if (packages.length > 0) {
      const [candidates] = await conn.execute(
        "SELECT id, message FROM enquiries WHERE package_id IS NULL AND message LIKE '[Package: %'"
      );
      for (const enq of candidates) {
        const msg = String(enq.message || '');
        const matched = packages.find((p) => msg.startsWith(`[Package: ${p.name}]`));
        if (matched) {
          await conn.execute('UPDATE enquiries SET package_id = ? WHERE id = ?', [matched.id, enq.id]);
          stats.backfilledEnquiries += 1;
        }
      }
    }

    return stats;
  } finally {
    if (!externalConn) {
      await conn.end();
    }
  }
}

if (require.main === module) {
  runMigrations()
    .then((stats) => {
      console.log('Migrations complete:', stats);
    })
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}

module.exports = { runMigrations };
