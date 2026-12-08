'use strict';

const { body, validationResult } = require('express-validator');
const packageModel = require('../models/packageModel');
const { processAndSaveImage, deleteUploadedFile } = require('../middleware/upload');
const { setFlash } = require('../middleware/flash');
const { formatInr } = require('./adminDashboardController');

const DEFAULT_PACKAGE_IMAGE = '/images/pkg-wedding.webp';
const PACKAGE_STATUSES = ['active', 'inactive'];

async function listPackages(req, res) {
  const packages = await packageModel.listAdminPackages();
  res.render('admin/packages', {
    pageTitle: 'Packages — VKS Catering Admin',
    packages,
    formatInr
  });
}

function renderAddForm(req, res) {
  res.render('admin/package-form', {
    pageTitle: 'Add Package — VKS Catering Admin',
    isEdit: false,
    formError: null,
    pkg: {
      name: '',
      description: '',
      price_per_head: '',
      min_guests: 50,
      inclusions: '',
      status: 'active',
      image: DEFAULT_PACKAGE_IMAGE
    }
  });
}

async function renderEditForm(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/packages');

  const pkg = await packageModel.getPackageById(id);
  if (!pkg) {
    return res.status(404).render('admin/not-found', {
      pageTitle: 'Package Not Found — VKS Catering Admin',
      message: `Package #${id} was not found.`
    });
  }

  return res.render('admin/package-form', {
    pageTitle: `Edit ${pkg.name} — VKS Catering Admin`,
    isEdit: true,
    formError: null,
    pkg
  });
}

const validatePackage = [
  body('name').trim().isLength({ min: 2, max: 120 }).withMessage('Package name must be between 2 and 120 characters.'),
  body('description').trim().isLength({ min: 5, max: 400 }).withMessage('Description must be between 5 and 400 characters.'),
  body('price_per_head')
    .trim()
    .matches(/^\d+(?:\.\d{1,2})?$/)
    .withMessage('Price per head must be a valid INR amount (max 2 decimals).')
    .custom((v) => {
      if (Number(v) <= 0 || Number(v) > 100000) throw new Error('Price per head must be greater than ₹0.');
      return true;
    }),
  body('min_guests').isInt({ min: 1, max: 10000 }).withMessage('Minimum guests must be between 1 and 10,000.').toInt(),
  body('inclusions').trim().isLength({ min: 3, max: 3000 }).withMessage('Please enter at least one inclusion line.'),
  body('status').trim().isIn(PACKAGE_STATUSES).withMessage('Invalid status.')
];

function renderPackageFormError(req, res, { isEdit, existingPkg, formError }) {
  return res.status(400).render('admin/package-form', {
    pageTitle: isEdit ? 'Edit Package — VKS Catering Admin' : 'Add Package — VKS Catering Admin',
    isEdit,
    formError,
    pkg: {
      id: existingPkg ? existingPkg.id : undefined,
      name: req.body.name || '',
      description: req.body.description || '',
      price_per_head: req.body.price_per_head || '',
      min_guests: req.body.min_guests || 50,
      inclusions: req.body.inclusions || '',
      status: req.body.status || 'active',
      image: existingPkg ? existingPkg.image : DEFAULT_PACKAGE_IMAGE
    }
  });
}

function normalizeInclusions(raw) {
  return String(raw || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

async function createPackage(req, res) {
  if (req.uploadError) {
    return renderPackageFormError(req, res, { isEdit: false, existingPkg: null, formError: req.uploadError });
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return renderPackageFormError(req, res, {
      isEdit: false,
      existingPkg: null,
      formError: errors.array({ onlyFirstError: true })[0].msg
    });
  }

  let imagePath = DEFAULT_PACKAGE_IMAGE;
  if (req.file) {
    try {
      imagePath = await processAndSaveImage(req.file.buffer, 'packages');
    } catch (err) {
      return renderPackageFormError(req, res, { isEdit: false, existingPkg: null, formError: err.message });
    }
  }

  try {
    await packageModel.createPackage({
      name: String(req.body.name).trim(),
      description: String(req.body.description).trim(),
      pricePerHead: Number(req.body.price_per_head),
      minGuests: Number(req.body.min_guests),
      inclusions: normalizeInclusions(req.body.inclusions),
      image: imagePath,
      status: String(req.body.status).trim()
    });
  } catch (err) {
    if (imagePath !== DEFAULT_PACKAGE_IMAGE) deleteUploadedFile(imagePath);
    throw err;
  }

  setFlash(req, 'success', `Package "${String(req.body.name).trim()}" created.`);
  return res.redirect('/admin/packages');
}

async function updatePackage(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/packages');

  const existing = await packageModel.getPackageById(id);
  if (!existing) {
    setFlash(req, 'error', 'Package not found.');
    return res.redirect('/admin/packages');
  }

  if (req.uploadError) {
    return renderPackageFormError(req, res, { isEdit: true, existingPkg: existing, formError: req.uploadError });
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return renderPackageFormError(req, res, {
      isEdit: true,
      existingPkg: existing,
      formError: errors.array({ onlyFirstError: true })[0].msg
    });
  }

  let nextImagePath = existing.image || DEFAULT_PACKAGE_IMAGE;
  let newUploadedPath = null;
  if (req.file) {
    try {
      newUploadedPath = await processAndSaveImage(req.file.buffer, 'packages');
      nextImagePath = newUploadedPath;
    } catch (err) {
      return renderPackageFormError(req, res, { isEdit: true, existingPkg: existing, formError: err.message });
    }
  }

  let updated = false;
  try {
    updated = await packageModel.updatePackage(id, {
      name: String(req.body.name).trim(),
      description: String(req.body.description).trim(),
      pricePerHead: Number(req.body.price_per_head),
      minGuests: Number(req.body.min_guests),
      inclusions: normalizeInclusions(req.body.inclusions),
      image: nextImagePath,
      status: String(req.body.status).trim()
    });
  } catch (err) {
    if (newUploadedPath) deleteUploadedFile(newUploadedPath);
    throw err;
  }

  if (!updated) {
    if (newUploadedPath) deleteUploadedFile(newUploadedPath);
    setFlash(req, 'error', 'Package no longer exists.');
    return res.redirect('/admin/packages');
  }

  if (newUploadedPath && existing.image && existing.image !== newUploadedPath) {
    deleteUploadedFile(existing.image);
  }

  setFlash(req, 'success', `Package "${String(req.body.name).trim()}" updated.`);
  return res.redirect('/admin/packages');
}

async function togglePackage(req, res) {
  const id = parseInt(req.params.id, 10);
  const toggled = await packageModel.togglePackageStatus(id);
  if (!toggled) {
    setFlash(req, 'error', 'Package not found.');
  } else {
    setFlash(req, 'success', `Package "${toggled.name}" is now ${toggled.status}.`);
  }
  return res.redirect('/admin/packages');
}

async function deletePackage(req, res) {
  const id = parseInt(req.params.id, 10);
  const result = await packageModel.deleteUnreferencedPackage(id);
  if (!result) {
    setFlash(req, 'error', 'Package not found.');
  } else if (!result.deleted) {
    setFlash(
      req,
      'error',
      `Cannot delete "${result.name}" because ${result.refCount} quote enquiry record(s) reference it. Deactivate it instead.`
    );
  } else {
    if (result.oldImage) deleteUploadedFile(result.oldImage);
    setFlash(req, 'success', `Package "${result.name}" deleted.`);
  }
  return res.redirect('/admin/packages');
}

module.exports = {
  listPackages,
  renderAddForm,
  renderEditForm,
  validatePackage,
  createPackage,
  updatePackage,
  togglePackage,
  deletePackage
};
