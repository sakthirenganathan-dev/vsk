'use strict';

const DEFAULT_WA_TEXT = 'Hello VKS Catering, I would like to enquire about catering.';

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
 * Remove unpaired UTF-16 surrogates so encodeURIComponent never throws URIError.
 * @param {string} str
 * @returns {string}
 */
function stripLoneSurrogates(str) {
  const s = String(str || '');
  if (typeof s.toWellFormed === 'function') {
    return s.toWellFormed();
  }
  return s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
}

function safeBuildUrl(base, text) {
  try {
    return `${base}?text=${encodeURIComponent(stripLoneSurrogates(text))}`;
  } catch (_) {
    return `${base}?text=${encodeURIComponent(DEFAULT_WA_TEXT)}`;
  }
}

/**
 * Binary-search the longest Unicode code-point prefix of `points`
 * where `buildText(prefix)` produces an encoded URL <= `maxUrlLength`.
 */
function fitByCodePoints(points, maxUrlLength, base, buildText, suffix = '') {
  const emptyCandidate = safeBuildUrl(base, buildText(''));
  if (emptyCandidate.length > maxUrlLength) {
    return null;
  }

  let lo = 0;
  let hi = points.length;
  let best = '';

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const rawSlice = points.slice(0, mid).join('').trimEnd();
    const candidateStr = mid < points.length && suffix ? `${rawSlice}${suffix}` : rawSlice;
    const candidateUrl = safeBuildUrl(base, buildText(candidateStr));
    if (candidateUrl.length <= maxUrlLength) {
      best = candidateStr;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return best;
}

/**
 * Build a wa.me URL and ensure the full encoded URL does not exceed maxUrlLength (~1800 chars).
 * Keeps event type and package lines intact; truncates notes first by Unicode code points,
 * reduces item lines only as a last resort, and enforces a strict final URL length cap.
 *
 * @param {string} whatsappNumber
 * @param {object} parts
 * @param {string[]} [parts.itemLines]
 * @param {string} [parts.packageLine]
 * @param {string} [parts.eventTypeLine]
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
    const cleanPlain = stripLoneSurrogates(parts.plainMessage);
    const full = safeBuildUrl(base, cleanPlain);
    if (full.length <= maxUrlLength) return full;

    const points = Array.from(cleanPlain);
    const fitted = fitByCodePoints(points, maxUrlLength, base, (s) => s, '...');
    if (fitted !== null) {
      return safeBuildUrl(base, fitted);
    }
    const bareFitted = fitByCodePoints(points, maxUrlLength, base, (s) => s, '');
    return bareFitted !== null ? safeBuildUrl(base, bareFitted) : base.slice(0, maxUrlLength);
  }

  const header = 'Hello VKS Catering, I would like to enquire about catering.';
  const allItems = Array.isArray(parts.itemLines)
    ? parts.itemLines.map((line) => stripLoneSurrogates(line))
    : [];
  let packageLine = stripLoneSurrogates(parts.packageLine || '');
  let eventTypeLine = stripLoneSurrogates(parts.eventTypeLine || '');
  let totalLine = stripLoneSurrogates(parts.estimatedTotalText || '');
  let eventLine = stripLoneSurrogates(parts.eventSummaryLine || '');
  let footer = 'Please share the final quotation.';
  const rawNotes = stripLoneSurrogates(String(parts.notes || '').trim());

  const assemble = (itemsSubset, droppedCount, noteStr, { includeTotal = true, includeFooter = true } = {}) => {
    const lines = [header];
    if (itemsSubset.length > 0 && droppedCount === 0) {
      lines.push(`Selected Items:\n${itemsSubset.join('\n')}`);
    } else if (itemsSubset.length > 0 && droppedCount > 0) {
      lines.push(`Selected Items:\n${itemsSubset.join('\n')}\n- ...and ${droppedCount} more item(s)`);
    } else if (droppedCount > 0) {
      lines.push(`Selected Items: ${droppedCount} item(s)`);
    }
    if (packageLine) lines.push(packageLine);
    if (eventTypeLine) lines.push(eventTypeLine);
    if (includeTotal && totalLine) lines.push(totalLine);
    if (eventLine) lines.push(eventLine);
    if (noteStr) lines.push(`Notes: ${noteStr}`);
    if (includeFooter && footer) lines.push(footer);
    return lines.join('\n');
  };

  let url = safeBuildUrl(base, assemble(allItems, 0, rawNotes));
  if (url.length <= maxUrlLength) return url;

  // Step 1: Trim notes first by Unicode code points while preserving items, package & event type
  if (rawNotes) {
    const notePoints = Array.from(rawNotes);
    const fittedNotes = fitByCodePoints(
      notePoints,
      maxUrlLength,
      base,
      (s) => assemble(allItems, 0, s),
      '...'
    );
    if (fittedNotes !== null) {
      url = safeBuildUrl(base, assemble(allItems, 0, fittedNotes));
      if (url.length <= maxUrlLength) return url;
    }
  }

  // Step 2: Reduce item lines while keeping packageLine and eventTypeLine intact
  let keptItems = allItems;
  let dropped = 0;
  if (allItems.length > 0) {
    let lo = 0;
    let hi = allItems.length - 1;
    let bestKeep = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const subset = allItems.slice(0, mid);
      const dropCount = allItems.length - mid;
      const testUrl = safeBuildUrl(base, assemble(subset, dropCount, ''));
      if (testUrl.length <= maxUrlLength) {
        bestKeep = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    keptItems = allItems.slice(0, bestKeep);
    dropped = allItems.length - bestKeep;
    url = safeBuildUrl(base, assemble(keptItems, dropped, ''));
    if (url.length <= maxUrlLength) return url;
  }

  // Step 3: Final hard cap — trim secondary lines first, keeping eventType & package lines intact if possible
  if (eventLine) {
    const fittedEvt = fitByCodePoints(
      Array.from(eventLine),
      maxUrlLength,
      base,
      (s) => {
        const prev = eventLine;
        eventLine = s;
        const out = assemble(keptItems, dropped, '');
        eventLine = prev;
        return out;
      },
      '...'
    );
    eventLine = fittedEvt || '';
    url = safeBuildUrl(base, assemble(keptItems, dropped, ''));
    if (url.length <= maxUrlLength) return url;
  }

  url = safeBuildUrl(base, assemble(keptItems, dropped, '', { includeFooter: false }));
  if (url.length <= maxUrlLength) return url;

  url = safeBuildUrl(base, assemble(keptItems, dropped, '', { includeTotal: false, includeFooter: false }));
  if (url.length <= maxUrlLength) return url;

  // Last-resort code-point cap on the remaining message (or minimal fallback)
  const remainingMsg = assemble(keptItems, dropped, '', { includeTotal: false, includeFooter: false });
  const capped = fitByCodePoints(Array.from(remainingMsg), maxUrlLength, base, (s) => s, '...');
  if (capped !== null) {
    return safeBuildUrl(base, capped);
  }

  const minimalCapped = fitByCodePoints(Array.from(DEFAULT_WA_TEXT), maxUrlLength, base, (s) => s, '');
  return minimalCapped !== null ? safeBuildUrl(base, minimalCapped) : base.slice(0, maxUrlLength);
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
