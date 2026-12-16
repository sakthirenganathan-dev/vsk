'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const STORAGE_KEY = 'vks_menu_selection_v1';
  const MAX_QTY = 9999;

  const i18nEl = document.getElementById('vksI18n');
  let i18nDict = {};
  if (i18nEl && i18nEl.textContent) {
    try {
      i18nDict = JSON.parse(i18nEl.textContent);
    } catch (_) {
      i18nDict = {};
    }
  }

  function t(key, vars = {}) {
    const raw = typeof i18nDict[key] === 'string' ? i18nDict[key] : '';
    return raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (m, k) => (
      Object.prototype.hasOwnProperty.call(vars, k) && vars[k] !== undefined && vars[k] !== null
        ? String(vars[k])
        : m
    ));
  }

  function getPageLang() {
    const langMeta = document.querySelector('meta[name="vks-lang"]');
    if (langMeta && langMeta.getAttribute('content')) {
      return langMeta.getAttribute('content').trim();
    }
    return (document.documentElement && document.documentElement.lang) || 'en';
  }

  const menuCols = Array.from(document.querySelectorAll('.menu-item-col'));
  const searchInput = document.getElementById('menuSearchInput');
  const searchClearBtn = document.getElementById('menuSearchClearBtn');
  const dietBtns = Array.from(document.querySelectorAll('[data-diet-filter]'));
  const catBtns = Array.from(document.querySelectorAll('[data-cat-filter]'));
  const resultCountEl = document.getElementById('menuResultCount');
  const emptyStateEl = document.getElementById('menuEmptyState');
  const resetFiltersBtn = document.getElementById('resetMenuFiltersBtn');

  const desktopListEl = document.getElementById('desktopSelectedList');
  const desktopCountEl = document.getElementById('desktopSummaryCount');

  const mobileListEl = document.getElementById('mobileSelectedList');
  const mobileCountEl = document.getElementById('mobileSummaryCount');

  const clearBtns = Array.from(document.querySelectorAll('.clear-selection-btn'));
  const openModalBtns = Array.from(document.querySelectorAll('.open-enquiry-modal-btn'));

  const enquiryModalEl = document.getElementById('enquiryModal');
  const mobileCollapseEl = document.getElementById('mobileSelectedCollapse');
  const successModalEl = document.getElementById('enquirySuccessModal');
  const enquiryForm = document.getElementById('menuEnquiryForm');
  const formAlertEl = document.getElementById('enquiryFormAlert');
  const submitBtn = document.getElementById('submitEnquiryBtn');
  const submitLabel = document.getElementById('submitEnquiryLabel');

  const modalSummaryItemsEl = document.getElementById('modalSummaryItems');
  const successEnquiryIdEl = document.getElementById('successEnquiryId');
  const successWaLinkEl = document.getElementById('successWhatsAppLink');
  const popupNoticeEl = document.getElementById('popupFallbackNotice');

  // Build catalog map from rendered DOM items (no pricing on customer side)
  const catalog = new Map();
  menuCols.forEach((col) => {
    const id = Number(col.dataset.itemId);
    catalog.set(id, {
      id,
      name: col.dataset.name,
      category: col.dataset.category,
      veg: col.dataset.veg,
      search: col.dataset.search
    });
  });

  // Selection map: itemId -> quantity (1..9999)
  let selection = new Map();
  let activeCategory = 'all';
  let activeDiet = 'all';

  function clampQty(val) {
    const parsed = parseInt(String(val), 10);
    if (Number.isNaN(parsed) || parsed <= 0) return 0;
    return Math.min(parsed, MAX_QTY);
  }

  function saveSelection() {
    try {
      if (selection.size === 0) {
        window.sessionStorage.removeItem(STORAGE_KEY);
        return;
      }
      const itemsObj = {};
      selection.forEach((qty, id) => {
        if (qty > 0) itemsObj[id] = qty;
      });
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, items: itemsObj }));
    } catch (_) {
      // Ignore sessionStorage restrictions
    }
  }

  function loadSelection() {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;

      // Ignore legacy/tampered payloads that include price or total fields
      if (Object.prototype.hasOwnProperty.call(parsed, 'price') ||
          Object.prototype.hasOwnProperty.call(parsed, 'total') ||
          Object.prototype.hasOwnProperty.call(parsed, 'estimatedTotal')) {
        window.sessionStorage.removeItem(STORAGE_KEY);
        return;
      }

      const sourceMap = parsed.version === 2 && parsed.items && typeof parsed.items === 'object'
        ? parsed.items
        : parsed;

      let hadLegacyPriceEntry = false;
      Object.entries(sourceMap).forEach(([k, v]) => {
        if (v && typeof v === 'object') {
          hadLegacyPriceEntry = true;
          return;
        }
        const id = Number(k);
        const qty = clampQty(v);
        if (catalog.has(id) && qty > 0) {
          selection.set(id, qty);
        }
      });

      if (hadLegacyPriceEntry && selection.size === 0) {
        window.sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch (_) {
      // Ignore malformed storage
    }
  }

  function syncStepperInputs() {
    document.querySelectorAll('.step-qty').forEach((input) => {
      const id = Number(input.dataset.itemId);
      input.value = String(selection.get(id) || 0);
    });
  }

  function buildSelectedItemRow(item, qty) {
    const row = document.createElement('div');
    row.className = 'd-flex justify-content-between align-items-center py-2 border-bottom gap-2';

    const info = document.createElement('div');
    info.className = 'min-w-0';

    const nameEl = document.createElement('div');
    nameEl.className = 'small fw-semibold text-truncate';
    nameEl.textContent = item.name;

    const metaEl = document.createElement('div');
    metaEl.className = 'text-muted';
    metaEl.style.fontSize = '0.75rem';
    metaEl.textContent = t('menu.summary.rowQty', { qty });

    info.appendChild(nameEl);
    info.appendChild(metaEl);

    const actions = document.createElement('div');
    actions.className = 'd-flex align-items-center gap-1 flex-shrink-0';

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'btn btn-sm btn-link vks-accent-text vks-remove-item-btn p-2';
    rmBtn.setAttribute('aria-label', t('menu.summary.removeAria', { name: item.name }));
    rmBtn.innerHTML = '<i class="bi bi-x-lg" aria-hidden="true"></i>';
    rmBtn.addEventListener('click', () => setItemQty(item.id, 0));

    actions.appendChild(rmBtn);
    row.appendChild(info);
    row.appendChild(actions);
    return row;
  }

  const clearConfirmTimers = new WeakMap();

  function resetClearConfirm(btn) {
    const timer = clearConfirmTimers.get(btn);
    if (timer) {
      clearTimeout(timer);
      clearConfirmTimers.delete(btn);
    }
    delete btn.dataset.confirmClear;
    btn.textContent = t('menu.sidebar.clearAll');
  }

  function renderSummary() {
    let dishCount = 0;
    let totalPlates = 0;

    desktopListEl.innerHTML = '';
    mobileListEl.innerHTML = '';

    selection.forEach((qty, id) => {
      const item = catalog.get(id);
      if (!item || qty <= 0) return;
      dishCount += 1;
      totalPlates += qty;

      desktopListEl.appendChild(buildSelectedItemRow(item, qty));
      mobileListEl.appendChild(buildSelectedItemRow(item, qty));
    });

    if (dishCount === 0) {
      const deskP = document.createElement('p');
      deskP.className = 'small text-muted mb-0';
      deskP.textContent = t('menu.sidebar.desktopEmpty');
      desktopListEl.appendChild(deskP);

      const mobP = document.createElement('p');
      mobP.className = 'small text-muted mb-0';
      mobP.textContent = t('menu.mobileBar.mobileEmpty');
      mobileListEl.appendChild(mobP);
    }

    const labelText = dishCount === 1
      ? t('menu.summary.oneDish', { qty: totalPlates })
      : t('menu.summary.manyDishes', { count: dishCount, qty: totalPlates });

    desktopCountEl.textContent = dishCount === 0 ? t('menu.sidebar.desktopZero') : labelText;
    mobileCountEl.textContent = dishCount === 0 ? t('menu.mobileBar.mobileZero') : labelText;
    if (modalSummaryItemsEl) {
      modalSummaryItemsEl.textContent = labelText;
    }

    clearBtns.forEach((btn) => {
      btn.classList.toggle('d-none', dishCount === 0);
      if (dishCount === 0) {
        resetClearConfirm(btn);
      }
    });
    openModalBtns.forEach((btn) => { btn.disabled = dishCount === 0; });
  }

  function setItemQty(id, nextQty) {
    const clamped = clampQty(nextQty);
    if (clamped > 0) {
      selection.set(id, clamped);
    } else {
      selection.delete(id);
    }
    saveSelection();
    syncStepperInputs();
    renderSummary();
  }

  function syncSearchClearButton() {
    if (!searchClearBtn) return;
    searchClearBtn.classList.toggle('d-none', !searchInput.value);
  }

  function applyFilters() {
    syncSearchClearButton();
    const term = (searchInput.value || '').trim().toLowerCase();
    let visibleCount = 0;

    menuCols.forEach((col) => {
      const matchesCat = activeCategory === 'all' || col.dataset.category === activeCategory;
      const matchesDiet = activeDiet === 'all' || col.dataset.veg === activeDiet;
      const matchesSearch = !term || (col.dataset.search || '').includes(term);

      const show = matchesCat && matchesDiet && matchesSearch;
      col.classList.toggle('d-none', !show);
      if (show) visibleCount += 1;
    });

    resultCountEl.textContent = t('menu.showingCount', { shown: visibleCount, total: menuCols.length });
    emptyStateEl.classList.toggle('d-none', visibleCount > 0);
  }

  // Event bindings for filters
  searchInput.addEventListener('input', applyFilters);

  if (searchClearBtn) {
    searchClearBtn.addEventListener('click', () => {
      searchInput.value = '';
      applyFilters();
      searchInput.focus();
    });
  }

  dietBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeDiet = btn.dataset.dietFilter || 'all';
      dietBtns.forEach((b) => b.classList.toggle('active', b === btn));
      applyFilters();
    });
  });

  catBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.catFilter || 'all';
      catBtns.forEach((b) => b.classList.toggle('active', b === btn));
      applyFilters();
    });
  });

  if (resetFiltersBtn) {
    resetFiltersBtn.addEventListener('click', () => {
      activeCategory = 'all';
      activeDiet = 'all';
      searchInput.value = '';
      dietBtns.forEach((b) => b.classList.toggle('active', b.dataset.dietFilter === 'all'));
      catBtns.forEach((b) => b.classList.toggle('active', b.dataset.catFilter === 'all'));
      applyFilters();
    });
  }

  // Steppers (-, direct typing, +)
  document.querySelectorAll('.step-dec').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.itemId);
      setItemQty(id, (selection.get(id) || 0) - 1);
    });
  });

  document.querySelectorAll('.step-inc').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.itemId);
      setItemQty(id, (selection.get(id) || 0) + 1);
    });
  });

  document.querySelectorAll('.step-qty').forEach((input) => {
    input.addEventListener('input', () => {
      const id = Number(input.dataset.itemId);
      if (input.value === '') {
        selection.delete(id);
        saveSelection();
        renderSummary();
        return;
      }
      const val = clampQty(input.value);
      if (val > 0) selection.set(id, val);
      else selection.delete(id);
      if (String(val) !== input.value && Number(input.value) > MAX_QTY) {
        input.value = String(MAX_QTY);
      }
      saveSelection();
      renderSummary();
    });

    input.addEventListener('blur', () => {
      const id = Number(input.dataset.itemId);
      setItemQty(id, input.value);
    });
  });

  clearBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.confirmClear !== '1') {
        btn.dataset.confirmClear = '1';
        btn.textContent = t('menu.sidebar.tapAgainClear');
        const timerId = setTimeout(() => {
          resetClearConfirm(btn);
        }, 3000);
        clearConfirmTimers.set(btn, timerId);
        return;
      }

      clearBtns.forEach(resetClearConfirm);
      selection.clear();
      saveSelection();
      syncStepperInputs();
      renderSummary();
    });
  });

  // Toggle body class so floating WhatsApp button hides while mobile drawer is expanded
  if (mobileCollapseEl) {
    mobileCollapseEl.addEventListener('show.bs.collapse', () => {
      document.body.classList.add('vks-drawer-open');
    });
    mobileCollapseEl.addEventListener('shown.bs.collapse', () => {
      document.body.classList.add('vks-drawer-open');
    });
    mobileCollapseEl.addEventListener('hidden.bs.collapse', () => {
      document.body.classList.remove('vks-drawer-open');
    });
  }

  // Modal triggers
  const bsEnquiryModal = enquiryModalEl && window.bootstrap ? window.bootstrap.Modal.getOrCreateInstance(enquiryModalEl) : null;
  const bsSuccessModal = successModalEl && window.bootstrap ? window.bootstrap.Modal.getOrCreateInstance(successModalEl) : null;

  function clearFormErrors() {
    formAlertEl.classList.add('d-none');
    formAlertEl.textContent = '';
    enquiryForm.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    enquiryForm.querySelectorAll('.invalid-feedback').forEach((el) => { el.textContent = ''; });
  }

  openModalBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (selection.size === 0) return;
      clearFormErrors();
      if (bsEnquiryModal) bsEnquiryModal.show();
    });
  });

  // Keep focused input comfortably visible inside modal when mobile keyboard opens
  if (enquiryForm) {
    enquiryForm.querySelectorAll('input, select, textarea').forEach((field) => {
      field.addEventListener('focus', () => {
        setTimeout(() => {
          field.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 250);
      });
    });

    enquiryForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFormErrors();

      if (selection.size === 0) {
        formAlertEl.textContent = t('forms.errors.selectDishFirst');
        formAlertEl.classList.remove('d-none');
        return;
      }

      const csrfMeta = document.querySelector('meta[name="csrf-token"]');
      const csrfToken = csrfMeta ? csrfMeta.getAttribute('content') : '';

      const itemsPayload = [];
      selection.forEach((quantity, menu_item_id) => {
        if (quantity > 0) itemsPayload.push({ menu_item_id, quantity });
      });

      const payload = {
        lang: getPageLang(),
        name: document.getElementById('enqName').value.trim(),
        phone: document.getElementById('enqPhone').value.trim(),
        event_type: document.getElementById('enqEventType').value,
        event_date: document.getElementById('enqEventDate').value,
        location: document.getElementById('enqLocation').value.trim(),
        guests: document.getElementById('enqGuests').value,
        notes: document.getElementById('enqNotes').value.trim(),
        company_website: document.getElementById('enqCompanyWebsite').value,
        items: itemsPayload
      };

      submitBtn.disabled = true;
      submitLabel.textContent = t('menu.modal.savingBtn');

      try {
        const res = await fetch('/api/enquiries', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'x-csrf-token': csrfToken
          },
          body: JSON.stringify(payload)
        });

        const rawText = await res.text();
        let data = null;
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch (_) {
          data = null;
        }

        if (!res.ok || !data || !data.ok) {
          let fallbackMsg = t('forms.errors.checkDetails');
          if (res.status === 429) {
            fallbackMsg = t('forms.errors.rateLimitEnquiry');
          } else if (res.status === 403) {
            fallbackMsg = t('forms.errors.csrfExpired');
          } else if (res.status >= 500) {
            fallbackMsg = t('forms.errors.serverUnavailable');
          }
          formAlertEl.textContent = (data && data.message) || fallbackMsg;
          formAlertEl.classList.remove('d-none');
          if (data && data.fieldErrors && typeof data.fieldErrors === 'object') {
            Object.entries(data.fieldErrors).forEach(([field, msg]) => {
              const inputEl = enquiryForm.querySelector(`[name="${field}"]`);
              const errEl = enquiryForm.querySelector(`[data-error-for="${field}"]`);
              if (inputEl) inputEl.classList.add('is-invalid');
              if (errEl) errEl.textContent = msg;
            });
          }
          return;
        }

        // Saved to DB before WhatsApp redirect: clear selection & show confirmation
        selection.clear();
        saveSelection();
        syncStepperInputs();
        renderSummary();
        enquiryForm.reset();

        if (bsEnquiryModal) bsEnquiryModal.hide();

        successEnquiryIdEl.textContent = `#${data.enquiryId}`;
        successWaLinkEl.href = data.whatsappUrl;

        const opened = window.open(data.whatsappUrl, '_blank', 'noopener,noreferrer');
        if (!opened || opened.closed) {
          popupNoticeEl.textContent = t('menu.modal.popupBlocked');
          popupNoticeEl.classList.remove('text-muted');
          popupNoticeEl.classList.add('vks-accent-text', 'fw-semibold');
        } else {
          popupNoticeEl.textContent = t('menu.modal.popupOpened');
          popupNoticeEl.classList.remove('vks-accent-text', 'fw-semibold');
          popupNoticeEl.classList.add('text-muted');
        }

        if (bsSuccessModal) bsSuccessModal.show();
      } catch (_) {
        formAlertEl.textContent = t('forms.errors.networkErrorEnquiry');
        formAlertEl.classList.remove('d-none');
      } finally {
        submitBtn.disabled = false;
        submitLabel.textContent = t('menu.modal.submitBtn');
      }
    });
  }

  // Init
  loadSelection();
  syncStepperInputs();
  renderSummary();
  applyFilters();
});
