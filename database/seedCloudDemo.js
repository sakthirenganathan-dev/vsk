'use strict';

const { runSchema } = require('./schemaRunner');
const { runSeedDemo, askYesConfirmation } = require('./seedDemo');
const { ensureSeedAdmin } = require('./seedAdmin');
const { pool } = require('../src/config/db');

/**
 * Explicit staging/cloud-demo bootstrapper:
 * Requires ALLOW_DEMO_SEED_ON_CLOUD=true AND either `--confirm` CLI flag or typing YES interactively.
 * Applies idempotent schema + migrations, INSERT IGNORE demo seed (never overwriting existing settings), and ensures admin exists.
 */
async function runCloudDemoSeed({ argv = process.argv.slice(2) } = {}) {
  if (process.env.ALLOW_DEMO_SEED_ON_CLOUD !== 'true') {
    console.error(
      'Refusing to run db:seed-cloud-demo: set ALLOW_DEMO_SEED_ON_CLOUD=true explicitly for a staging/demo database.'
    );
    process.exitCode = 1;
    return { executed: false, reason: 'cloud_flag_missing' };
  }

  const hasConfirmFlag = argv.includes('--confirm');
  if (!hasConfirmFlag) {
    const answer = await askYesConfirmation(
      'Cloud Demo Setup: this will apply schema/migrations, insert missing demo rows (INSERT IGNORE), and ensure initial admin exists.\nExisting settings and customized rows will NOT be overwritten.\nType YES to confirm: '
    );
    if (answer !== 'YES') {
      console.log('Aborted. Cloud demo seed did not run.');
      return { executed: false, reason: 'aborted' };
    }
  }

  await runSchema();
  await runSeedDemo({ skipPrompt: true, allowCloudDemo: true });
  const adminRes = await ensureSeedAdmin();
  console.log('Cloud demo admin check:', {
    created: Boolean(adminRes.created),
    email: adminRes.email || '(configured)',
    reason: adminRes.reason || (adminRes.created ? 'created' : 'already_exists')
  });

  return { executed: true, adminRes };
}

if (require.main === module) {
  runCloudDemoSeed()
    .then(async (res) => {
      await pool.end();
      if (res && res.executed) {
        console.log('Cloud demo database bootstrap complete.');
      }
    })
    .catch(async (err) => {
      console.error('Cloud demo seed failed:', err.message);
      try { await pool.end(); } catch (_) {}
      process.exit(1);
    });
}

module.exports = { runCloudDemoSeed };
