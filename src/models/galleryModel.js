'use strict';

const { query } = require('../config/db');

async function getActiveGalleryImages() {
  return query(
    `SELECT id, image, caption, category, sort_order
     FROM gallery_images
     WHERE status = ?
     ORDER BY sort_order ASC, id ASC`,
    ['active']
  );
}

module.exports = {
  getActiveGalleryImages
};
