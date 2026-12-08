'use strict';

const readline = require('readline');
const { config, validateConfig } = require('../src/config/env');
const { withTransaction, pool } = require('../src/config/db');

function askConfirmation(promptText) {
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

async function clearDemoData() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run db:clear-demo when NODE_ENV=production.');
    process.exitCode = 1;
    return;
  }

  validateConfig();

  const answer = await askConfirmation(
    'This will permanently delete sample enquiries, enquiry_items, bookings, customers, and reviews (keeping admins, catalog, FAQs, gallery, and settings).\nType YES to confirm: '
  );

  if (answer !== 'YES') {
    console.log('Aborted. No records were deleted.');
    return;
  }

  const deletedCounts = await withTransaction(async (conn) => {
    const [ei] = await conn.execute('DELETE FROM enquiry_items');
    const [bk] = await conn.execute('DELETE FROM bookings');
    const [en] = await conn.execute('DELETE FROM enquiries');
    const [cu] = await conn.execute('DELETE FROM customers');
    const [rv] = await conn.execute('DELETE FROM reviews');
    return {
      enquiry_items: ei.affectedRows,
      bookings: bk.affectedRows,
      enquiries: en.affectedRows,
      customers: cu.affectedRows,
      reviews: rv.affectedRows
    };
  });

  console.log('Demo data cleared:', deletedCounts);
}

if (require.main === module) {
  clearDemoData()
    .catch((err) => {
      console.error('Failed to clear demo data:', err.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
    });
}

module.exports = { clearDemoData };
