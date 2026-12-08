'use strict';

const { query } = require('../config/db');

async function getActiveFaqs() {
  return query(
    `SELECT id, question, answer, sort_order
     FROM faqs
     WHERE status = ?
     ORDER BY sort_order ASC, id ASC`,
    ['active']
  );
}

module.exports = {
  getActiveFaqs
};
