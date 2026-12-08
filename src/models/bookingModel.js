'use strict';

const { query } = require('../config/db');

async function listBookings({
  page = 1,
  limit = 20,
  q = '',
  status = 'all',
  dateFrom = '',
  dateTo = ''
}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
  const offset = (safePage - 1) * safeLimit;

  const where = [];
  const params = [];

  if (status && status !== 'all') {
    where.push('b.status = ?');
    params.push(status);
  }
  if (dateFrom) {
    where.push('b.event_date >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    where.push('b.event_date <= ?');
    params.push(dateTo);
  }
  if (q && q.trim()) {
    const like = `%${q.trim()}%`;
    where.push('(c.name LIKE ? OR c.phone LIKE ? OR b.location LIKE ?)');
    params.push(like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const sumTotalExpr = status === 'cancelled'
    ? 'COALESCE(SUM(b.total_amount), 0)'
    : "COALESCE(SUM(CASE WHEN b.status <> 'cancelled' THEN b.total_amount ELSE 0 END), 0)";
  const sumAdvanceExpr = status === 'cancelled'
    ? 'COALESCE(SUM(b.advance_amount), 0)'
    : "COALESCE(SUM(CASE WHEN b.status <> 'cancelled' THEN b.advance_amount ELSE 0 END), 0)";
  const sumBalanceExpr = status === 'cancelled'
    ? 'COALESCE(SUM(b.balance_amount), 0)'
    : "COALESCE(SUM(CASE WHEN b.status <> 'cancelled' THEN b.balance_amount ELSE 0 END), 0)";

  const [aggRows] = [
    await query(
      `SELECT COUNT(*) AS totalCount,
              ${sumTotalExpr} AS sumTotal,
              ${sumAdvanceExpr} AS sumAdvance,
              ${sumBalanceExpr} AS sumBalance
       FROM bookings b
       INNER JOIN customers c ON c.id = b.customer_id
       ${whereSql}`,
      params
    )
  ];

  const agg = aggRows[0] || { totalCount: 0, sumTotal: 0, sumAdvance: 0, sumBalance: 0 };
  const total = Number(agg.totalCount || 0);
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));

  const rows = await query(
    `SELECT b.id, b.enquiry_id, b.customer_id, b.event_date, b.location, b.guests,
            b.total_amount, b.advance_amount, b.balance_amount, b.status, b.created_at,
            c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email
     FROM bookings b
     INNER JOIN customers c ON c.id = b.customer_id
     ${whereSql}
     ORDER BY b.event_date ASC, b.id DESC
     LIMIT ${safeLimit} OFFSET ${offset}`,
    params
  );

  return {
    rows,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages,
    sums: {
      totalAmount: Number(agg.sumTotal || 0),
      advanceAmount: Number(agg.sumAdvance || 0),
      balanceAmount: Number(agg.sumBalance || 0)
    }
  };
}

async function getBookingById(id) {
  const rows = await query(
    `SELECT b.id, b.enquiry_id, b.customer_id, b.event_date, b.location, b.guests,
            b.total_amount, b.advance_amount, b.balance_amount, b.status, b.created_at,
            c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
            e.event_type AS enquiry_event_type, e.source AS enquiry_source
     FROM bookings b
     INNER JOIN customers c ON c.id = b.customer_id
     LEFT JOIN enquiries e ON e.id = b.enquiry_id
     WHERE b.id = ?
     LIMIT 1`,
    [Number(id)]
  );
  return rows[0] || null;
}

async function updateBookingById(id, { eventDate, location, guests, totalAmount, advanceAmount, status }) {
  const balanceAmount = Math.round((Number(totalAmount) - Number(advanceAmount)) * 100) / 100;
  const result = await query(
    `UPDATE bookings
     SET event_date = ?, location = ?, guests = ?, total_amount = ?, advance_amount = ?, balance_amount = ?, status = ?
     WHERE id = ?`,
    [eventDate, location, Number(guests), Number(totalAmount), Number(advanceAmount), balanceAmount, status, Number(id)]
  );
  return { affectedRows: result.affectedRows, balanceAmount };
}

module.exports = {
  listBookings,
  getBookingById,
  updateBookingById
};
