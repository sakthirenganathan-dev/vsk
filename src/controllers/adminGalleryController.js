'use strict';

const { body, validationResult } = require('express-validator');
const galleryModel = require('../models/galleryModel');
const { processAndSaveImage, deleteUploadedFile } = require('../middleware/upload');
const { setFlash } = require('../middleware/flash');

const ALLOWED_STATUSES = ['active', 'hidden'];

async function listGallery(req, res) {
  const images = await galleryModel.listAdminGalleryImages();
  const editId = req.query.edit ? parseInt(req.query.edit, 10) : null;
  const editItem = editId ? images.find((img) => img.id === editId) || null : null;

  res.render('admin/gallery', {
    pageTitle: 'Gallery — VKS Catering Admin',
    images,
    editItem
  });
}

const validateGalleryMeta = [
  body('category').trim().isLength({ min: 2, max: 60 }).withMessage('Category must be between 2 and 60 characters.'),
  body('caption').optional({ values: 'falsy' }).trim().isLength({ max: 200 }).withMessage('Caption cannot exceed 200 characters.'),
  body('caption_ta').optional({ values: 'falsy' }).trim().isLength({ max: 200 }).withMessage('Tamil caption cannot exceed 200 characters.'),
  body('sort_order').optional({ values: 'falsy' }).isInt({ min: 0, max: 9999 }).withMessage('Sort order must be 0–9999.').toInt(),
  body('status').trim().isIn(ALLOWED_STATUSES).withMessage('Invalid gallery status.')
];

async function uploadGalleryImages(req, res) {
  if (req.uploadError) {
    setFlash(req, 'error', req.uploadError);
    return res.redirect('/admin/gallery');
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    setFlash(req, 'error', errors.array({ onlyFirstError: true })[0].msg);
    return res.redirect('/admin/gallery');
  }

  const files = Array.isArray(req.files) ? req.files : [];
  if (files.length === 0) {
    setFlash(req, 'error', 'Please select at least one image (up to 10 files).');
    return res.redirect('/admin/gallery');
  }

  const savedPaths = [];
  try {
    for (const f of files) {
      const saved = await processAndSaveImage(f.buffer, 'gallery');
      savedPaths.push(saved);
    }
  } catch (err) {
    for (const p of savedPaths) deleteUploadedFile(p);
    setFlash(req, 'error', err.message || 'One or more uploaded images were invalid or corrupt.');
    return res.redirect('/admin/gallery');
  }

  const baseOrder = Number(req.body.sort_order) || 0;
  const category = String(req.body.category).trim();
  const caption = req.body.caption ? String(req.body.caption).trim() : '';
  const captionTa = req.body.caption_ta ? String(req.body.caption_ta).trim() : null;
  const status = String(req.body.status).trim();

  try {
    for (let i = 0; i < savedPaths.length; i++) {
      await galleryModel.createGalleryImage({
        image: savedPaths[i],
        caption,
        captionTa,
        category,
        sortOrder: baseOrder + i,
        status
      });
    }
  } catch (err) {
    for (const p of savedPaths) deleteUploadedFile(p);
    throw err;
  }

  setFlash(req, 'success', `Uploaded ${savedPaths.length} gallery image(s) as WebP.`);
  return res.redirect('/admin/gallery');
}

async function updateGalleryItem(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/gallery');

  const existing = await galleryModel.getGalleryImageById(id);
  if (!existing) {
    setFlash(req, 'error', 'Gallery item not found.');
    return res.redirect('/admin/gallery');
  }

  if (req.uploadError) {
    setFlash(req, 'error', req.uploadError);
    return res.redirect(`/admin/gallery?edit=${id}`);
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    setFlash(req, 'error', errors.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/admin/gallery?edit=${id}`);
  }

  let nextImage = existing.image;
  let newUploaded = null;
  if (req.file) {
    try {
      newUploaded = await processAndSaveImage(req.file.buffer, 'gallery');
      nextImage = newUploaded;
    } catch (err) {
      setFlash(req, 'error', err.message);
      return res.redirect(`/admin/gallery?edit=${id}`);
    }
  }

  let updated = false;
  try {
    updated = await galleryModel.updateGalleryImage(id, {
      image: nextImage,
      caption: req.body.caption ? String(req.body.caption).trim() : '',
      captionTa: req.body.caption_ta ? String(req.body.caption_ta).trim() : null,
      category: String(req.body.category).trim(),
      sortOrder: req.body.sort_order !== undefined && req.body.sort_order !== '' ? Number(req.body.sort_order) : 0,
      status: String(req.body.status).trim()
    });
  } catch (err) {
    if (newUploaded) deleteUploadedFile(newUploaded);
    throw err;
  }

  if (!updated) {
    if (newUploaded) deleteUploadedFile(newUploaded);
    setFlash(req, 'error', 'Gallery item no longer exists.');
    return res.redirect('/admin/gallery');
  }

  if (newUploaded && existing.image && existing.image !== newUploaded) {
    deleteUploadedFile(existing.image);
  }

  setFlash(req, 'success', 'Gallery item updated.');
  return res.redirect('/admin/gallery');
}

async function deleteGalleryItem(req, res) {
  const id = parseInt(req.params.id, 10);
  const result = await galleryModel.deleteGalleryImage(id);
  if (!result) {
    setFlash(req, 'error', 'Gallery item not found.');
  } else {
    deleteUploadedFile(result.oldImage);
    setFlash(req, 'success', 'Gallery image deleted.');
  }
  return res.redirect('/admin/gallery');
}

module.exports = {
  listGallery,
  validateGalleryMeta,
  uploadGalleryImages,
  updateGalleryItem,
  deleteGalleryItem
};
