'use strict';

document.addEventListener('DOMContentLoaded', () => {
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

  const catBtns = Array.from(document.querySelectorAll('[data-gallery-cat]'));
  const galleryCols = Array.from(document.querySelectorAll('.gallery-item-col'));
  const lightboxEl = document.getElementById('galleryLightboxModal');
  const lightboxImg = document.getElementById('lightboxImg');
  const lightboxCaption = document.getElementById('lightboxCaption');
  const lightboxCat = document.getElementById('lightboxCategory');
  const lightboxCounter = document.getElementById('lightboxCounter');
  const galleryResultCount = document.getElementById('galleryResultCount');
  const prevBtn = document.getElementById('lightboxPrevBtn');
  const nextBtn = document.getElementById('lightboxNextBtn');

  if (!lightboxEl) return;

  const bsLightbox = window.bootstrap ? window.bootstrap.Modal.getOrCreateInstance(lightboxEl) : null;
  let visibleTriggers = [];
  let currentIndex = 0;
  let lastTriggerEl = null;

  function refreshVisibleTriggers() {
    visibleTriggers = Array.from(document.querySelectorAll('.gallery-item-col:not(.d-none) .vks-gallery-trigger'));
    if (galleryResultCount) {
      galleryResultCount.textContent = t('gallery.showingCount', {
        shown: visibleTriggers.length,
        total: galleryCols.length
      });
    }
  }

  function showSlide(index) {
    if (visibleTriggers.length === 0) return;
    currentIndex = (index + visibleTriggers.length) % visibleTriggers.length;
    const trigger = visibleTriggers[currentIndex];

    lightboxImg.src = trigger.dataset.imgSrc || '';
    lightboxImg.alt = trigger.dataset.imgCaption || t('gallery.lightbox.imageAltFallback');
    lightboxImg.classList.remove('d-none');
    lightboxCaption.textContent = trigger.dataset.imgCaption || '';
    lightboxCat.textContent = trigger.dataset.imgCategory || '';
    lightboxCounter.textContent = `${currentIndex + 1} / ${visibleTriggers.length}`;
  }

  catBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const chosen = btn.dataset.galleryCat || 'all';
      catBtns.forEach((b) => b.classList.toggle('active', b === btn));

      galleryCols.forEach((col) => {
        const show = chosen === 'all' || col.dataset.category === chosen;
        col.classList.toggle('d-none', !show);
      });

      refreshVisibleTriggers();
    });
  });

  document.querySelectorAll('.vks-gallery-trigger').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      refreshVisibleTriggers();
      lastTriggerEl = trigger;
      const idx = visibleTriggers.indexOf(trigger);
      showSlide(idx >= 0 ? idx : 0);
      if (bsLightbox) bsLightbox.show();
    });
  });

  prevBtn.addEventListener('click', () => showSlide(currentIndex - 1));
  nextBtn.addEventListener('click', () => showSlide(currentIndex + 1));

  document.addEventListener('keydown', (e) => {
    if (!lightboxEl.classList.contains('show')) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      showSlide(currentIndex - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      showSlide(currentIndex + 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (bsLightbox) bsLightbox.hide();
    }
  });

  const PLACEHOLDER_SRC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  lightboxEl.addEventListener('hidden.bs.modal', () => {
    lightboxImg.classList.add('d-none');
    lightboxImg.src = PLACEHOLDER_SRC;
    if (lastTriggerEl && typeof lastTriggerEl.focus === 'function') {
      window.requestAnimationFrame(() => lastTriggerEl.focus());
    }
  });

  refreshVisibleTriggers();
});
