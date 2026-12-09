'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const modalEl = document.getElementById('packageEnquiryModal');
  const successModalEl = document.getElementById('packageSuccessModal');
  const form = document.getElementById('packageEnquiryForm');
  const pkgIdInput = document.getElementById('pkgIdInput');
  const pkgTitleEl = document.getElementById('pkgSelectedTitle');
  const pkgRateEl = document.getElementById('pkgRateNote');
  const pkgEstEl = document.getElementById('pkgEstTotal');
  const pkgGuestsInput = document.getElementById('pkgGuests');
  const alertEl = document.getElementById('pkgFormAlert');
  const submitBtn = document.getElementById('pkgSubmitBtn');
  const submitLabel = document.getElementById('pkgSubmitLabel');

  const successIdEl = document.getElementById('pkgSuccessId');
  const successNameEl = document.getElementById('pkgSuccessName');
  const successTotalEl = document.getElementById('pkgSuccessTotal');
  const successWaEl = document.getElementById('pkgSuccessWaLink');
  const popupNoticeEl = document.getElementById('pkgPopupNotice');

  if (!modalEl || !form) return;

  const bsModal = window.bootstrap ? window.bootstrap.Modal.getOrCreateInstance(modalEl) : null;
  const bsSuccessModal = successModalEl && window.bootstrap ? window.bootstrap.Modal.getOrCreateInstance(successModalEl) : null;

  let currentPkgRate = 0;

  function formatInr(amount) {
    return '₹' + Number(amount).toLocaleString('en-IN', {
      maximumFractionDigits: 2,
      minimumFractionDigits: Number(amount) % 1 === 0 ? 0 : 2
    });
  }

  function updateEstimate() {
    const guests = Math.max(0, parseInt(pkgGuestsInput.value || '0', 10) || 0);
    pkgEstEl.textContent = `Est. ${formatInr(currentPkgRate * guests)}`;
  }

  function clearErrors() {
    alertEl.classList.add('d-none');
    alertEl.textContent = '';
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    form.querySelectorAll('.invalid-feedback').forEach((el) => { el.textContent = ''; });
  }

  document.querySelectorAll('.open-package-modal-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearErrors();
      const id = btn.dataset.pkgId;
      const name = btn.dataset.pkgName;
      currentPkgRate = Number(btn.dataset.pkgPrice) || 0;
      const minGuests = Math.max(1, Number(btn.dataset.pkgMin) || 50);

      pkgIdInput.value = id;
      pkgTitleEl.textContent = name;
      pkgRateEl.textContent = `Rate: ${formatInr(currentPkgRate)} / guest (min ${minGuests})`;
      pkgGuestsInput.value = String(minGuests);
      updateEstimate();

      if (bsModal) bsModal.show();
    });
  });

  pkgGuestsInput.addEventListener('input', updateEstimate);

  form.querySelectorAll('input, select, textarea').forEach((field) => {
    field.addEventListener('focus', () => {
      setTimeout(() => {
        field.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 250);
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();

    const csrfMeta = document.querySelector('meta[name="csrf-token"]');
    const csrfToken = csrfMeta ? csrfMeta.getAttribute('content') : '';

    const payload = {
      package_id: pkgIdInput.value,
      name: document.getElementById('pkgName').value.trim(),
      phone: document.getElementById('pkgPhone').value.trim(),
      event_type: document.getElementById('pkgEventType').value,
      event_date: document.getElementById('pkgEventDate').value,
      location: document.getElementById('pkgLocation').value.trim(),
      guests: pkgGuestsInput.value,
      notes: document.getElementById('pkgNotes').value.trim(),
      company_website: document.getElementById('pkgCompanyWebsite').value,
      source: 'package'
    };

    submitBtn.disabled = true;
    submitLabel.textContent = 'Saving Enquiry...';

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
          fallbackMsg = 'Too many requests submitted from this network. Please try again later.';
        } else if (res.status === 403) {
          fallbackMsg = 'Your security session expired. Please refresh the page and try again.';
        } else if (res.status >= 500) {
          fallbackMsg = 'We hit a server problem while saving your enquiry. Please call us or message us directly on WhatsApp.';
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
      if (bsModal) bsModal.hide();

      successIdEl.textContent = `#${data.enquiryId}`;
      successNameEl.textContent = data.packageName || 'Selected Package';
      successTotalEl.textContent = formatInr(data.estimatedTotal);
      successWaEl.href = data.whatsappUrl;

      const opened = window.open(data.whatsappUrl, '_blank', 'noopener,noreferrer');
      if (!opened || opened.closed) {
        popupNoticeEl.textContent = 'Your browser blocked the automatic WhatsApp tab. Please tap "Open WhatsApp Message" below.';
        popupNoticeEl.classList.remove('text-muted');
        popupNoticeEl.classList.add('vks-maroon-text', 'fw-semibold');
      } else {
        popupNoticeEl.textContent = 'WhatsApp opened in a new tab. You can also reopen it anytime below.';
        popupNoticeEl.classList.remove('vks-maroon-text', 'fw-semibold');
        popupNoticeEl.classList.add('text-muted');
      }

      if (bsSuccessModal) bsSuccessModal.show();
    } catch (_) {
      alertEl.textContent = 'Network error while saving your enquiry. Please try again.';
      alertEl.classList.remove('d-none');
    } finally {
      submitBtn.disabled = false;
      submitLabel.textContent = 'Save & Enquire on WhatsApp';
    }
  });
});
