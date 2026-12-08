'use strict';

const { runSchema } = require('./schemaRunner');
const { runSeedDemo, askYesConfirmation } = require('./seedDemo');
const { ensureSeedAdmin } = require('./seedAdmin');
const { pool } = require('../src/config/db');

/**
 * Development convenience setup: applies schema.sql, seed.sql (INSERT IGNORE), and seeds admin.
 * Refuses to run when NODE_ENV=production.
 */
async function runSetup() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run db:setup when NODE_ENV=production. Run "npm run db:schema" and "npm run db:seed-admin" instead.');
    process.exitCode = 1;
    return { executed: false, reason: 'production_blocked' };
  }

  const answer = await askYesConfirmation(
    'Development DB Setup: this will apply schema.sql, seed.sql (demo data, INSERT IGNORE), and seed initial admin if empty.\nExisting settings, prices, and WhatsApp number will NOT be overwritten.\nType YES to confirm: '
  );
  if (answer !== 'YES') {
    console.log('Aborted. Database setup did not run.');
    return { executed: false, reason: 'aborted' };
  }

  await runSchema();
  await runSeedDemo({ skipPrompt: true });

  const adminRes = await ensureSeedAdmin();
  console.log('Admin seed:', adminRes);
  return { executed: true, adminRes };
}

if (require.main === module) {
  runSetup()
    .then(async (res) => {
      await pool.end();
      if (res && res.executed) {
        console.log('Database setup complete.');
      }
    })
    .catch(async (err) => {
      console.error('Database setup failed:', err.message);
      try { await pool.end(); } catch (_) {}
      process.exit(1);
    });
}

module.exports = { runSetup };
