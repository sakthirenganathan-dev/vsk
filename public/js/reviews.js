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

  function t(key) {
    return typeof i18nDict[key] === 'string' ? i18nDict[key] : '';
  }

  function getPageLang() {
    const langMeta = document.querySelector('meta[name="vks-lang"]');
    if (langMeta && langMeta.getAttribute('content')) {
      return langMeta.getAttribute('content').trim();
    }
    return (document.documentElement && document.documentElement.lang) || 'en';
  }

  const form = document.getElementById('publicReviewForm');
  const successEl = document.getElementById('reviewFormSuccess');
  const alertEl = document.getElementById('reviewFormAlert');
  const submitBtn = document.getElementById('reviewSubmitBtn');
  const submitLabel = document.getElementById('reviewSubmitLabel');

  if (!form) return;

  function clearMessages() {
    successEl.classList.add('d-none');
    successEl.textContent = '';
    alertEl.classList.add('d-none');
    alertEl.textContent = '';
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    form.querySelectorAll('.invalid-feedback').forEach((el) => { el.textContent = ''; });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessages();

    const csrfMeta = document.querySelector('meta[name="csrf-token"]');
    const csrfToken = csrfMeta ? csrfMeta.getAttribute('content') : '';
    const ratingChecked = form.querySelector('input[name="rating"]:checked');

    const payload = {
      lang: getPageLang(),
      customer_name: document.getElementById('revName').value.trim(),
      rating: ratingChecked ? ratingChecked.value : '5',
      review: document.getElementById('revMessage').value.trim(),
      company_website: document.getElementById('revCompanyWebsite').value
    };

    submitBtn.disabled = true;
    submitLabel.textContent = t('reviews.submittingBtn');

    try {
      const res = await fetch('/api/reviews', {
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
        let fallbackMsg = t('forms.errors.checkReviewFields');
        if (res.status === 429) {
          fallbackMsg = t('forms.errors.rateLimitReview');
        } else if (res.status === 403) {
          fallbackMsg = t('forms.errors.csrfExpired');
        } else if (res.status >= 500) {
          fallbackMsg = t('forms.errors.serverUnavailableShort');
        }
        alertEl.textContent = (data && data.message) || fallbackMsg;
        alertEl.classList.remove('d-none');
        if (data && data.fieldErrors && typeof data.fieldErrors === 'object') {
          Object.entries(data.fieldErrors).forEach(([field, msg]) => {
            const inputEl = form.querySelector(`[name="${field}"]`);
            const errEl = form.querySelector(`[data-error-for="${field}"]`);
            if (inputEl) inputEl.classList.add('is-invalid');
            if (errEl) errEl.textContent = msg;
          });
        }
        return;
      }

      form.reset();
      const star5 = document.getElementById('revStar5');
      if (star5) star5.checked = true;
      successEl.textContent = data.message;
      successEl.classList.remove('d-none');
    } catch (_) {
      alertEl.textContent = t('forms.errors.networkErrorReview');
      alertEl.classList.remove('d-none');
    } finally {
      submitBtn.disabled = false;
      submitLabel.textContent = t('reviews.submitBtn');
    }
  });
});
