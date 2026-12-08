'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const sharp = require('sharp');
const { isRequestValid, invalidCsrfTokenError } = require('./csrf');

sharp.cache(false);

const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB
const ALLOWED_FOLDERS = new Set(['menu', 'packages', 'gallery']);
const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');

/**
 * Detect actual image format by inspecting magic bytes only.
 * Rejects SVG, GIF, PDF, PHP/HTML renamed to .jpg, zero-byte buffers, etc.
 * @param {Buffer} buf
 * @returns {'jpeg'|'png'|'webp'|null}
 */
function detectImageMagicBytes(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) {
    return null;
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function safeImageFileFilter(req, file, cb) {
  // Reject missing/invalid CSRF tokens immediately before buffering file bytes
  if (!isRequestValid(req)) {
    req.csrfRejected = true;
    return cb(invalidCsrfTokenError);
  }
  const orig = String(file.originalname || '');
  const lower = orig.toLowerCase();
  if (
    orig.includes('..') ||
    orig.includes('/') ||
    orig.includes('\\') ||
    lower.includes('%2e') ||
    lower.includes('%2f') ||
    lower.includes('%5c')
  ) {
    return cb(new Error('Invalid filename characters.'));
  }
  return cb(null, true);
}

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1
  },
  fileFilter: safeImageFileFilter
});

/**
 * Parse a single image into memory and capture friendly Multer errors on req.uploadError
 * so CSRF verification still runs cleanly afterwards.
 */
function parseSingleImage(fieldName = 'image') {
  const mw = memoryUpload.single(fieldName);
  return (req, res, next) => {
    mw(req, res, (err) => {
      if (err) {
        if (req.csrfRejected || err === invalidCsrfTokenError) {
          return next(invalidCsrfTokenError);
        }
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            req.uploadError = 'Image file is too large (max 2 MB).';
          } else {
            req.uploadError = `Upload error: ${err.message}`;
          }
          return next();
        }
        req.uploadError = err.message || 'Unable to read uploaded file.';
        return next();
      }
      return next();
    });
  };
}

/**
 * Validate magic bytes, auto-rotate, strip metadata, resize <= 1200px, convert to WebP,
 * and write to uploads/<folder>/<uuid>.webp.
 * @param {Buffer} buffer
 * @param {'menu'|'packages'|'gallery'} folder
 * @returns {Promise<string>} Public URL path starting with /uploads/
 */
async function processAndSaveImage(buffer, folder) {
  if (!ALLOWED_FOLDERS.has(folder)) {
    throw new Error('Invalid upload target folder.');
  }

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Uploaded image file is empty (0 bytes).');
  }

  const detected = detectImageMagicBytes(buffer);
  if (!detected) {
    throw new Error('Unsupported or invalid image format. Only valid JPEG, PNG, and WebP images are allowed.');
  }

  const targetDir = path.join(UPLOADS_ROOT, folder);
  fs.mkdirSync(targetDir, { recursive: true });

  const filename = `${crypto.randomUUID()}.webp`;
  const destPath = path.join(targetDir, filename);

  try {
    const pipeline = sharp(buffer, { failOn: 'error' });
    const meta = await pipeline.metadata();
    if (!meta || !meta.width || !meta.height) {
      throw new Error('Corrupt image dimensions.');
    }

    await sharp(buffer, { failOn: 'error' })
      .rotate()
      .resize({
        width: 1200,
        height: 1200,
        fit: 'inside',
        withoutEnlargement: true
      })
      .webp({ quality: 80 })
      .toFile(destPath);
  } catch (err) {
    if (fs.existsSync(destPath)) {
      try { fs.unlinkSync(destPath); } catch (_) {}
    }
    throw new Error('The uploaded file appears to be corrupt or unreadable as an image.');
  }

  return `/uploads/${folder}/${filename}`;
}

/**
 * Safely delete an uploaded file only if its resolved path is strictly inside uploads/.
 * Ignores default /images/* seed files and prevents path traversal.
 * @param {string|null|undefined} publicPath
 */
function deleteUploadedFile(publicPath) {
  if (!publicPath || typeof publicPath !== 'string') return false;
  if (!publicPath.startsWith('/uploads/')) return false;

  const rel = publicPath.replace(/^\/+/, '');
  const resolved = path.resolve(process.cwd(), rel);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) {
    return false;
  }
  if (fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
      return true;
    } catch (_) {
      return false;
    }
  }
  return false;
}

function parseMultipleImages(fieldName = 'images', maxCount = 10) {
  const multiUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_FILE_SIZE,
      files: maxCount
    },
    fileFilter: safeImageFileFilter
  }).array(fieldName, maxCount);

  return (req, res, next) => {
    multiUpload(req, res, (err) => {
      if (err) {
        if (req.csrfRejected || err === invalidCsrfTokenError) {
          return next(invalidCsrfTokenError);
        }
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            req.uploadError = 'One or more images are too large (max 2 MB each).';
          } else if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
            req.uploadError = `You can upload at most ${maxCount} images per submit.`;
          } else {
            req.uploadError = `Upload error: ${err.message}`;
          }
          return next();
        }
        req.uploadError = err.message || 'Unable to read uploaded files.';
        return next();
      }
      return next();
    });
  };
}

module.exports = {
  MAX_FILE_SIZE,
  detectImageMagicBytes,
  parseSingleImage,
  parseMultipleImages,
  processAndSaveImage,
  deleteUploadedFile
};
