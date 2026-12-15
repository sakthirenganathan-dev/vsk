'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('quoteEnquiryForm');
  const alertEl = document.getElementById('quoteFormAlert');
  const submitBtn = document.getElementById('quoteSubmitBtn');
  const submitLabel = document.getElementById('quoteSubmitLabel');
  const successModalEl = document.getElementById('quoteSuccessModal');
  const successIdEl = document.getElementById('quoteSuccessId');
  const successWaEl = document.getElementById('quoteSuccessWaLink');
  const popupNoticeEl = document.getElementById('quotePopupNotice');

  if (!form) return;
  const bsSuccessModal = successModalEl && window.bootstrap ? window.bootstrap.Modal.getOrCreateInstance(successModalEl) : null;

  function clearErrors() {
    alertEl.classList.add('d-none');
    alertEl.textContent = '';
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    form.querySelectorAll('.invalid-feedback').forEach((el) => { el.textContent = ''; });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();

    const csrfMeta = document.querySelector('meta[name="csrf-token"]');
    const csrfToken = csrfMeta ? csrfMeta.getAttribute('content') : '';

    const pkgSelect = document.getElementById('quotePackageId');
    const payload = {
      name: document.getElementById('quoteName').value.trim(),
      phone: document.getElementById('quotePhone').value.trim(),
      email: document.getElementById('quoteEmail').value.trim(),
      event_type: document.getElementById('quoteEventType').value,
      event_date: document.getElementById('quoteEventDate').value,
      guests: document.getElementById('quoteGuests').value,
      location: document.getElementById('quoteLocation').value.trim(),
      package_id: pkgSelect && pkgSelect.value ? pkgSelect.value : '',
      notes: document.getElementById('quoteNotes').value.trim(),
      company_website: document.getElementById('quoteCompanyWebsite').value,
      source: 'quote'
    };

    submitBtn.disabled = true;
    submitLabel.textContent = 'Saving Quote Request...';

    try {
      const res = await fetch('/api/quotes', {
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
        let fallbackMsg = 'Please check your details and try again.';
        if (res.status === 429) {
          fallbackMsg = 'Too many quote requests submitted from this network. Please wait a few minutes or message us directly on WhatsApp.';
        } else if (res.status === 403) {
          fallbackMsg = 'Your security session expired. Please refresh the page and try again.';
        } else if (res.status >= 500) {
          fallbackMsg = 'Our service is temporarily unavailable. Please try again shortly or message us directly on WhatsApp.';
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
      successIdEl.textContent = `#${data.enquiryId}`;
      successWaEl.href = data.whatsappUrl;

      const opened = window.open(data.whatsappUrl, '_blank', 'noopener,noreferrer');
      if (!opened || opened.closed) {
        popupNoticeEl.textContent = 'Your browser blocked the automatic WhatsApp tab. Please tap "Open WhatsApp Message" below.';
        popupNoticeEl.classList.remove('text-muted');
        popupNoticeEl.classList.add('vks-accent-text', 'fw-semibold');
      } else {
        popupNoticeEl.textContent = 'WhatsApp opened in a new tab. You can also reopen it below anytime.';
        popupNoticeEl.classList.remove('vks-accent-text', 'fw-semibold');
        popupNoticeEl.classList.add('text-muted');
      }

      if (bsSuccessModal) bsSuccessModal.show();
    } catch (_) {
      alertEl.textContent = 'Network error while saving your quote request. Please try again.';
      alertEl.classList.remove('d-none');
    } finally {
      submitBtn.disabled = false;
      submitLabel.textContent = 'Save Quote Request & Open WhatsApp';
    }
  });
});
