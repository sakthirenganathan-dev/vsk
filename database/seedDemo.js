'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const mysql = require('mysql2/promise');
const { buildDbSetupConnectionOptions } = require('./schemaRunner');

function askYesConfirmation(promptText) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    rl.question(promptText, (answer) => {
      rl.close();
      resolve(String(answer || '').trim());
    });
  });
}

/**
 * Seed development sample data from database/seed.sql.
 * Refuses to run when NODE_ENV=production.
 */
async function runSeedDemo({ skipPrompt = false } = {}) {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run db:seed-demo when NODE_ENV=production.');
    process.exitCode = 1;
    return { executed: false, reason: 'production_blocked' };
  }

  if (!skipPrompt) {
    const answer = await askYesConfirmation(
      'This will insert missing sample rows from database/seed.sql (development only; existing settings/prices/WhatsApp are preserved with INSERT IGNORE).\nType YES to confirm: '
    );
    if (answer !== 'YES') {
      console.log('Aborted. No demo seed changes were applied.');
      return { executed: false, reason: 'aborted' };
    }
  }

  const conn = await mysql.createConnection(buildDbSetupConnectionOptions());
  try {
    const seedSql = fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8');
    await conn.query(seedSql);
    console.log('Applied database/seed.sql');
  } finally {
    await conn.end();
  }

  return { executed: true };
}

if (require.main === module) {
  runSeedDemo()
    .then((res) => {
      if (res && res.executed) {
        console.log('Demo seed complete.');
      }
    })
    .catch((err) => {
      console.error('Demo seed failed:', err.message);
      process.exit(1);
    });
}

module.exports = { runSeedDemo, askYesConfirmation };
