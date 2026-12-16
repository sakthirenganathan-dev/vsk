'use strict';

const { body, validationResult } = require('express-validator');
const menuItemModel = require('../models/menuItemModel');
const categoryModel = require('../models/categoryModel');
const { processAndSaveImage, deleteUploadedFile } = require('../middleware/upload');
const { setFlash } = require('../middleware/flash');

const DEFAULT_MENU_IMAGE = '/images/dish-veg-meals.webp';
const MEAL_TYPES = ['breakfast', 'lunch', 'starters', 'sweets', 'all_day'];
const ITEM_STATUSES = ['active', 'inactive'];

function sanitizeReturnQuery(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const params = new URLSearchParams(raw.replace(/^\?/, ''));
  const clean = new URLSearchParams();
  for (const key of ['q', 'category_id', 'diet', 'status', 'tamil', 'page']) {
    const val = params.get(key);
    if (val) clean.set(key, val);
  }
  const str = clean.toString();
  return str ? `?${str}` : '';
}

function buildFiltersFromQuery(qObj = {}) {
  return {
    page: Math.max(1, parseInt(qObj.page, 10) || 1),
    q: typeof qObj.q === 'string' ? qObj.q.trim() : '',
    categoryId: qObj.category_id && qObj.category_id !== 'all' ? String(parseInt(qObj.category_id, 10) || 'all') : 'all',
    diet: ['veg', 'nonveg'].includes(qObj.diet) ? qObj.diet : 'all',
    status: ['active', 'inactive', 'archived'].includes(qObj.status) ? qObj.status : 'all',
    tamil: ['missing', 'present'].includes(qObj.tamil) ? qObj.tamil : 'all'
  };
}

async function listMenu(req, res) {
  const filters = buildFiltersFromQuery(req.query);
  const [result, categories] = await Promise.all([
    menuItemModel.listAdminMenuItems({
      page: filters.page,
      limit: 20,
      q: filters.q,
      categoryId: filters.categoryId,
      diet: filters.diet,
      status: filters.status,
      tamil: filters.tamil
    }),
    categoryModel.getAllCategoriesWithCounts()
  ]);

  const returnQuery = sanitizeReturnQuery(
    new URLSearchParams({
      q: filters.q,
      category_id: filters.categoryId,
      diet: filters.diet,
      status: filters.status,
      tamil: filters.tamil,
      page: String(result.page)
    }).toString()
  );

  res.render('admin/menu', {
    pageTitle: 'Menu Items — VKS Catering Admin',
    items: result.rows,
    categories,
    filters,
    returnQuery,
    pagination: {
      page: result.page,
      totalPages: result.totalPages,
      total: result.total
    }
  });
}

async function renderAddForm(req, res) {
  const categories = await categoryModel.getAllCategoriesWithCounts();
  const returnQuery = sanitizeReturnQuery(req.query.returnQuery);

  res.render('admin/menu-form', {
    pageTitle: 'Add Menu Item — VKS Catering Admin',
    isEdit: false,
    categories,
    mealTypes: MEAL_TYPES,
    returnQuery,
    formError: null,
    item: {
      category_id: categories[0] ? categories[0].id : '',
      name: '',
      name_ta: '',
      description: '',
      description_ta: '',
      is_veg: 1,
      meal_type: 'lunch',
      status: 'active',
      sort_order: 0,
      image: DEFAULT_MENU_IMAGE
    }
  });
}

async function renderEditForm(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/menu');

  const [item, categories] = await Promise.all([
    menuItemModel.getMenuItemById(id),
    categoryModel.getAllCategoriesWithCounts()
  ]);
  if (!item) {
    return res.status(404).render('admin/not-found', {
      pageTitle: 'Menu Item Not Found — VKS Catering Admin',
      message: `Menu item #${id} was not found.`
    });
  }

  return res.render('admin/menu-form', {
    pageTitle: `Edit ${item.name} — VKS Catering Admin`,
    isEdit: true,
    categories,
    mealTypes: MEAL_TYPES,
    returnQuery: sanitizeReturnQuery(req.query.returnQuery),
    formError: null,
    item
  });
}

const validateMenuItem = [
  body('name').trim().isLength({ min: 2, max: 140 }).withMessage('Dish name must be between 2 and 140 characters.'),
  body('name_ta').optional({ values: 'falsy' }).trim().isLength({ max: 140 }).withMessage('Tamil dish name cannot exceed 140 characters.'),
  body('category_id').isInt({ min: 1 }).withMessage('Please select a valid category.').toInt(),
  body('description').trim().isLength({ min: 5, max: 320 }).withMessage('Description must be between 5 and 320 characters.'),
  body('description_ta').optional({ values: 'falsy' }).trim().isLength({ max: 320 }).withMessage('Tamil description cannot exceed 320 characters.'),
  body('is_veg').isIn(['0', '1']).withMessage('Please choose Veg or Non-Veg.'),
  body('meal_type').trim().isIn(MEAL_TYPES).withMessage('Invalid meal type.'),
  body('status').trim().isIn(ITEM_STATUSES).withMessage('Invalid status.'),
  body('sort_order').optional({ values: 'falsy' }).isInt({ min: 0, max: 9999 }).withMessage('Sort order must be 0–9999.').toInt()
];

async function renderFormWithError(req, res, { isEdit, existingItem, formError }) {
  const categories = await categoryModel.getAllCategoriesWithCounts();
  return res.status(400).render('admin/menu-form', {
    pageTitle: isEdit ? 'Edit Menu Item — VKS Catering Admin' : 'Add Menu Item — VKS Catering Admin',
    isEdit,
    categories,
    mealTypes: MEAL_TYPES,
    returnQuery: sanitizeReturnQuery(req.body && req.body.returnQuery),
    formError,
    item: {
      id: existingItem ? existingItem.id : undefined,
      category_id: Number(req.body.category_id) || (existingItem && existingItem.category_id) || '',
      name: req.body.name || '',
      name_ta: req.body.name_ta || '',
      description: req.body.description || '',
      description_ta: req.body.description_ta || '',
      is_veg: req.body.is_veg === '0' ? 0 : 1,
      meal_type: req.body.meal_type || 'lunch',
      status: req.body.status || 'active',
      sort_order: req.body.sort_order || 0,
      image: existingItem ? existingItem.image : DEFAULT_MENU_IMAGE
    }
  });
}

async function createMenu(req, res) {
  const returnQuery = sanitizeReturnQuery(req.body && req.body.returnQuery);

  if (req.uploadError) {
    return renderFormWithError(req, res, { isEdit: false, existingItem: null, formError: req.uploadError });
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return renderFormWithError(req, res, {
      isEdit: false,
      existingItem: null,
      formError: errors.array({ onlyFirstError: true })[0].msg
    });
  }

  const cat = await categoryModel.getCategoryById(req.body.category_id);
  if (!cat) {
    return renderFormWithError(req, res, { isEdit: false, existingItem: null, formError: 'Selected category does not exist.' });
  }

  let imagePath = DEFAULT_MENU_IMAGE;
  if (req.file) {
    try {
      imagePath = await processAndSaveImage(req.file.buffer, 'menu');
    } catch (err) {
      return renderFormWithError(req, res, { isEdit: false, existingItem: null, formError: err.message });
    }
  }

  try {
    await menuItemModel.createMenuItem({
      categoryId: Number(req.body.category_id),
      name: String(req.body.name).trim(),
      nameTa: req.body.name_ta ? String(req.body.name_ta).trim() : null,
      description: String(req.body.description).trim(),
      descriptionTa: req.body.description_ta ? String(req.body.description_ta).trim() : null,
      image: imagePath,
      isVeg: req.body.is_veg === '1',
      mealType: String(req.body.meal_type).trim(),
      status: String(req.body.status).trim(),
      sortOrder: req.body.sort_order || 0
    });
  } catch (err) {
    if (imagePath !== DEFAULT_MENU_IMAGE) deleteUploadedFile(imagePath);
    throw err;
  }

  setFlash(req, 'success', `Menu item "${String(req.body.name).trim()}" created.`);
  return res.redirect(`/admin/menu${returnQuery}`);
}

async function updateMenu(req, res) {
  const id = parseInt(req.params.id, 10);
  if (!id || id < 1) return res.redirect('/admin/menu');

  const existing = await menuItemModel.getMenuItemById(id);
  if (!existing) {
    setFlash(req, 'error', 'Menu item not found.');
    return res.redirect('/admin/menu');
  }

  const returnQuery = sanitizeReturnQuery(req.body && req.body.returnQuery);

  if (req.uploadError) {
    return renderFormWithError(req, res, { isEdit: true, existingItem: existing, formError: req.uploadError });
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return renderFormWithError(req, res, {
      isEdit: true,
      existingItem: existing,
      formError: errors.array({ onlyFirstError: true })[0].msg
    });
  }

  const cat = await categoryModel.getCategoryById(req.body.category_id);
  if (!cat) {
    return renderFormWithError(req, res, { isEdit: true, existingItem: existing, formError: 'Selected category does not exist.' });
  }

  let nextImagePath = existing.image || DEFAULT_MENU_IMAGE;
  let newUploadedPath = null;

  if (req.file) {
    try {
      newUploadedPath = await processAndSaveImage(req.file.buffer, 'menu');
      nextImagePath = newUploadedPath;
    } catch (err) {
      return renderFormWithError(req, res, { isEdit: true, existingItem: existing, formError: err.message });
    }
  }

  let updated = false;
  try {
    updated = await menuItemModel.updateMenuItem(id, {
      categoryId: Number(req.body.category_id),
      name: String(req.body.name).trim(),
      nameTa: req.body.name_ta ? String(req.body.name_ta).trim() : null,
      description: String(req.body.description).trim(),
      descriptionTa: req.body.description_ta ? String(req.body.description_ta).trim() : null,
      image: nextImagePath,
      isVeg: req.body.is_veg === '1',
      mealType: String(req.body.meal_type).trim(),
      status: existing.status === 'archived' ? 'archived' : String(req.body.status).trim(),
      sortOrder: req.body.sort_order !== undefined && req.body.sort_order !== '' ? Number(req.body.sort_order) : 0
    });
  } catch (err) {
    if (newUploadedPath) deleteUploadedFile(newUploadedPath);
    throw err;
  }

  if (!updated) {
    if (newUploadedPath) deleteUploadedFile(newUploadedPath);
    setFlash(req, 'error', 'Menu item no longer exists.');
    return res.redirect(`/admin/menu${returnQuery}`);
  }

  if (newUploadedPath && existing.image && existing.image !== newUploadedPath) {
    deleteUploadedFile(existing.image);
  }

  setFlash(req, 'success', `Menu item "${String(req.body.name).trim()}" updated.`);
  return res.redirect(`/admin/menu${returnQuery}`);
}

async function toggleStatus(req, res) {
  const id = parseInt(req.params.id, 10);
  const returnQuery = sanitizeReturnQuery(req.body && req.body.returnQuery);
  const resToggle = await menuItemModel.toggleMenuItemStatus(id);

  if (!resToggle) {
    setFlash(req, 'error', 'Cannot toggle status for missing or archived item.');
  } else {
    setFlash(req, 'success', `"${resToggle.name}" marked as ${resToggle.status}.`);
  }
  return res.redirect(`/admin/menu${returnQuery}`);
}

async function deleteOrArchive(req, res) {
  const id = parseInt(req.params.id, 10);
  const returnQuery = sanitizeReturnQuery(req.body && req.body.returnQuery);
  const result = await menuItemModel.deleteOrArchiveMenuItem(id);

  if (!result) {
    setFlash(req, 'error', 'Menu item not found.');
  } else if (result.action === 'archived') {
    setFlash(
      req,
      'success',
      `"${result.name}" is referenced by ${result.refCount} enquiry record(s), so it was archived instead of deleted to preserve enquiry history.`
    );
  } else {
    if (result.oldImage) deleteUploadedFile(result.oldImage);
    setFlash(req, 'success', `"${result.name}" was permanently deleted.`);
  }
  return res.redirect(`/admin/menu${returnQuery}`);
}

async function restoreItem(req, res) {
  const id = parseInt(req.params.id, 10);
  const returnQuery = sanitizeReturnQuery(req.body && req.body.returnQuery);
  const ok = await menuItemModel.restoreMenuItem(id);

  if (ok) {
    setFlash(req, 'success', 'Archived menu item restored to active status.');
  } else {
    setFlash(req, 'error', 'Unable to restore menu item.');
  }
  return res.redirect(`/admin/menu${returnQuery}`);
}

module.exports = {
  listMenu,
  renderAddForm,
  renderEditForm,
  validateMenuItem,
  createMenu,
  updateMenu,
  toggleStatus,
  deleteOrArchive,
  restoreItem
};
