'use strict';

const { body, validationResult } = require('express-validator');
const categoryModel = require('../models/categoryModel');
const { setFlash } = require('../middleware/flash');

const ALLOWED_STATUSES = ['active', 'inactive'];

async function listCategories(req, res) {
  const categories = await categoryModel.getAllCategoriesWithCounts();
  const editId = req.query.edit ? parseInt(req.query.edit, 10) : null;
  const editCategory = editId ? categories.find((c) => c.id === editId) || null : null;

  res.render('admin/categories', {
    pageTitle: 'Categories — VKS Catering Admin',
    categories,
    editCategory
  });
}

const validateCategory = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Category name must be between 2 and 80 characters.'),
  body('name_ta')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 80 })
    .withMessage('Tamil category name cannot exceed 80 characters.'),
  body('sort_order')
    .optional({ values: 'falsy' })
    .isInt({ min: 0, max: 9999 })
    .withMessage('Sort order must be an integer (0–9999).')
    .toInt(),
  body('status')
    .trim()
    .isIn(ALLOWED_STATUSES)
    .withMessage('Invalid category status.')
];

async function createCategory(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    setFlash(req, 'error', errors.array({ onlyFirstError: true })[0].msg);
    return res.redirect('/admin/categories');
  }

  await categoryModel.createCategory({
    name: String(req.body.name).trim(),
    nameTa: req.body.name_ta ? String(req.body.name_ta).trim() : null,
    sortOrder: req.body.sort_order || 0,
    status: String(req.body.status).trim()
  });

  setFlash(req, 'success', 'Category created successfully.');
  return res.redirect('/admin/categories');
}

async function updateCategory(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/categories');

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    setFlash(req, 'error', errors.array({ onlyFirstError: true })[0].msg);
    return res.redirect(`/admin/categories?edit=${id}`);
  }

  const existing = await categoryModel.getCategoryById(id);
  if (!existing) {
    setFlash(req, 'error', 'Category not found.');
    return res.redirect('/admin/categories');
  }

  const upd = await categoryModel.updateCategory(id, {
    name: String(req.body.name).trim(),
    nameTa: req.body.name_ta ? String(req.body.name_ta).trim() : null,
    sortOrder: req.body.sort_order !== undefined && req.body.sort_order !== '' ? Number(req.body.sort_order) : 0,
    status: String(req.body.status).trim()
  });

  if (!upd.updated) {
    setFlash(req, 'error', 'Category not found or could not be updated.');
    return res.redirect('/admin/categories');
  }

  setFlash(req, 'success', `Category "${String(req.body.name).trim()}" updated.`);
  return res.redirect('/admin/categories');
}

async function deleteCategory(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/categories');

  const result = await categoryModel.deleteCategoryIfEmpty(id);
  if (!result.deleted) {
    setFlash(
      req,
      'error',
      `Cannot delete category because it contains ${result.itemCount} menu item(s). Deactivate it instead.`
    );
  } else {
    setFlash(req, 'success', 'Category deleted permanently.');
  }

  return res.redirect('/admin/categories');
}

module.exports = {
  listCategories,
  validateCategory,
  createCategory,
  updateCategory,
  deleteCategory
};
