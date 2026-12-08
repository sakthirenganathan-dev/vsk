'use strict';

/**
 * Normalize a WhatsApp number to digits only (international format without '+' or spaces).
 * @param {string} raw
 * @returns {string}
 */
function normalizeWhatsAppNumber(raw) {
  return String(raw || '').replace(/\D/g, '');
}

/**
 * Validate international WhatsApp number (10 to 15 digits, no '+' or spaces).
 * @param {string} raw
 * @returns {boolean}
 */
function isValidWhatsAppNumber(raw) {
  return /^[1-9]\d{9,14}$/.test(String(raw || '').trim());
}

/**
 * Build a wa.me URL and ensure the full encoded URL does not exceed maxUrlLength (~1800 chars).
 * Keeps the Selected Items list intact and shortens notes/message first if needed.
 *
 * @param {string} whatsappNumber
 * @param {object} parts
 * @param {string[]} [parts.itemLines]
 * @param {string} [parts.estimatedTotalText]
 * @param {string} [parts.eventSummaryLine]
 * @param {string} [parts.notes]
 * @param {string} [parts.plainMessage]
 * @param {number} [maxUrlLength=1800]
 * @returns {string}
 */
function buildWhatsAppUrl(whatsappNumber, parts = {}, maxUrlLength = 1800) {
  const cleanNumber = normalizeWhatsAppNumber(whatsappNumber);
  const base = `https://wa.me/${cleanNumber}`;

  if (parts.plainMessage && !parts.itemLines) {
    const encoded = encodeURIComponent(parts.plainMessage);
    const full = `${base}?text=${encoded}`;
    if (full.length <= maxUrlLength) return full;
    // Trim plain message safely by decoding incrementally or slicing raw chars
    let text = String(parts.plainMessage);
    while (text.length > 20 && `${base}?text=${encodeURIComponent(text + '...')}`.length > maxUrlLength) {
      text = text.slice(0, Math.floor(text.length * 0.85));
    }
    return `${base}?text=${encodeURIComponent(text + '...')}`;
  }

  const header = 'Hello VKS Catering, I would like to enquire about catering.';
  const hasItems = Array.isArray(parts.itemLines) && parts.itemLines.length > 0;
  const itemsBlock = hasItems ? `Selected Items:\n${parts.itemLines.join('\n')}` : '';
  const packageLine = parts.packageLine || '';
  const eventTypeLine = parts.eventTypeLine || '';
  const totalLine = parts.estimatedTotalText || '';
  const eventLine = parts.eventSummaryLine || '';
  const footer = 'Please share the final quotation.';

  let notes = String(parts.notes || '').trim();

  const assemble = (noteStr) => {
    const lines = [header];
    if (itemsBlock) lines.push(itemsBlock);
    if (packageLine) lines.push(packageLine);
    if (eventTypeLine) lines.push(eventTypeLine);
    if (totalLine) lines.push(totalLine);
    if (eventLine) lines.push(eventLine);
    if (noteStr) lines.push(`Notes: ${noteStr}`);
    lines.push(footer);
    return lines.join('\n');
  };

  let url = `${base}?text=${encodeURIComponent(assemble(notes))}`;
  if (url.length <= maxUrlLength) return url;

  // Step 1: Shorten notes while preserving item list
  while (notes.length > 0 && url.length > maxUrlLength) {
    if (notes.length <= 15) {
      notes = '';
    } else {
      notes = notes.slice(0, Math.floor(notes.length * 0.6)).trimEnd() + '...';
    }
    url = `${base}?text=${encodeURIComponent(assemble(notes))}`;
  }
  if (url.length <= maxUrlLength) return url;

  // Step 2: If item list itself is massive, truncate gracefully with an overflow indicator
  const items = [...(parts.itemLines || [])];
  let dropped = 0;
  while (items.length > 1 && url.length > maxUrlLength) {
    items.pop();
    dropped += 1;
    const truncatedBlock = `Selected Items:\n${items.join('\n')}\n- ...and ${dropped} more item(s)`;
    const fallbackMsg = [header, truncatedBlock, totalLine, eventLine, footer].filter(Boolean).join('\n');
    url = `${base}?text=${encodeURIComponent(fallbackMsg)}`;
  }

  return url;
}

/**
 * Normalize customer phone into international WhatsApp digits (defaults 10-digit Indian mobile to 91XXXXXXXXXX).
 * @param {string} raw
 * @returns {string}
 */
function formatCustomerWhatsAppNumber(raw) {
  const digits = normalizeWhatsAppNumber(raw);
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`;
  }
  return digits;
}

module.exports = {
  normalizeWhatsAppNumber,
  isValidWhatsAppNumber,
  formatCustomerWhatsAppNumber,
  buildWhatsAppUrl
};
