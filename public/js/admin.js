'use strict';

document.addEventListener('DOMContentLoaded', () => {
  // Initialize Bootstrap tooltips (e.g., Total Revenue definition)
  if (window.bootstrap) {
    document.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((el) => {
      window.bootstrap.Tooltip.getOrCreateInstance(el);
    });
  }

  // Live balance preview on Convert to Booking / Edit Booking forms
  const totalInput = document.getElementById('bookingTotalInput');
  const advanceInput = document.getElementById('bookingAdvanceInput');
  const balancePreview = document.getElementById('bookingBalancePreview');

  if (totalInput && advanceInput && balancePreview) {
    const updateBalance = () => {
      const total = parseFloat(totalInput.value || '0') || 0;
      const adv = parseFloat(advanceInput.value || '0') || 0;
      const bal = Math.max(0, total - adv);
      balancePreview.textContent = '₹' + bal.toLocaleString('en-IN', {
        maximumFractionDigits: 2,
        minimumFractionDigits: bal % 1 === 0 ? 0 : 2
      });
    };
    totalInput.addEventListener('input', updateBalance);
    advanceInput.addEventListener('input', updateBalance);
    updateBalance();
  }

  // Live image file preview on Menu & Package forms
  const fileInput = document.getElementById('imageFileInput');
  const previewImg = document.getElementById('imagePreviewImg');
  if (fileInput && previewImg) {
    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      const objectUrl = URL.createObjectURL(file);
      previewImg.src = objectUrl;
      previewImg.onload = () => URL.revokeObjectURL(objectUrl);
    });
  }

  // Accessible confirmation modal for delete/archive forms
  const confirmModalEl = document.getElementById('adminConfirmModal');
  const confirmMsgEl = document.getElementById('adminConfirmMessage');
  const confirmProceedBtn = document.getElementById('adminConfirmProceedBtn');
  let pendingForm = null;

  if (confirmModalEl && window.bootstrap) {
    const bsConfirmModal = window.bootstrap.Modal.getOrCreateInstance(confirmModalEl);

    document.querySelectorAll('form[data-confirm]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        if (form.dataset.confirmed === '1') return;
        e.preventDefault();
        pendingForm = form;
        confirmMsgEl.textContent = form.dataset.confirm || 'Are you sure you want to proceed?';
        bsConfirmModal.show();
      });
    });

    confirmProceedBtn.addEventListener('click', () => {
      if (!pendingForm) return;
      pendingForm.dataset.confirmed = '1';
      bsConfirmModal.hide();
      pendingForm.submit();
    });
  }

  // Live preview for Social Media & Site Settings
  const settingsForm = document.getElementById('settingsForm');
  if (settingsForm) {
    const mapText = [
      ['setSiteTitle', 'prevSiteTitle'],
      ['setTagline', 'prevTagline'],
      ['setAddress', 'prevAddress'],
      ['setPhone', 'prevPhone'],
      ['setEmail', 'prevEmail'],
      ['setHours', 'prevHours']
    ];
    mapText.forEach(([inputId, targetId]) => {
      const inp = document.getElementById(inputId);
      const tgt = document.getElementById(targetId);
      if (inp && tgt) {
        inp.addEventListener('input', () => {
          tgt.textContent = inp.value.trim() || '—';
        });
      }
    });

    const waInput = document.getElementById('setWa');
    const waLink = document.getElementById('prevWaLink');
    const waText = document.getElementById('prevWaText');
    if (waInput && waLink && waText) {
      waInput.addEventListener('input', () => {
        const val = waInput.value.trim();
        const digits = val.replace(/\D/g, '');
        waLink.href = digits ? `https://wa.me/${digits}` : '#';
        waText.textContent = val ? `wa.me/${val}` : 'wa.me/—';
      });
    }

    const socialFields = [
      ['setInstagram', 'prevIgLink'],
      ['setFacebook', 'prevFbLink'],
      ['setYoutube', 'prevYtLink'],
      ['setGoogleMap', 'prevMapLink']
    ];
    const socialWarn = document.getElementById('prevSocialWarn');

    const isSafeHttpsUrl = (raw) => {
      try {
        const u = new URL(raw);
        return u.protocol === 'https:' ? u.toString() : null;
      } catch (_) {
        return null;
      }
    };

    const refreshSocialPreview = () => {
      let hasInvalid = false;
      socialFields.forEach(([inputId, linkId]) => {
        const inp = document.getElementById(inputId);
        const lnk = document.getElementById(linkId);
        if (!inp || !lnk) return;
        const val = inp.value.trim();
        if (!val) {
          lnk.setAttribute('href', '#');
          lnk.classList.add('opacity-25');
          return;
        }
        const safeHref = isSafeHttpsUrl(val);
        if (safeHref) {
          lnk.setAttribute('href', safeHref);
          lnk.classList.remove('opacity-25');
        } else {
          lnk.setAttribute('href', '#');
          lnk.classList.add('opacity-25');
          hasInvalid = true;
        }
      });
      if (socialWarn) {
        socialWarn.classList.toggle('d-none', !hasInvalid);
      }
    };

    socialFields.forEach(([inputId]) => {
      const inp = document.getElementById(inputId);
      if (inp) {
        inp.addEventListener('input', refreshSocialPreview);
      }
    });
    refreshSocialPreview();

    const mapInput = document.getElementById('setMapEmbed');
    const mapFrame = document.getElementById('prevMapFrame');
    const mapWarn = document.getElementById('prevMapWarn');
    if (mapInput && mapFrame && mapWarn) {
      mapInput.addEventListener('input', () => {
        let candidate = mapInput.value.trim();
        const iframeMatch = candidate.match(/<iframe\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
        if (iframeMatch) {
          candidate = (iframeMatch[1] || iframeMatch[2] || '').replace(/&amp;/g, '&').trim();
        }
        try {
          const u = new URL(candidate);
          if (u.protocol === 'https:' && u.hostname.toLowerCase() === 'www.google.com' && u.pathname.startsWith('/maps/embed')) {
            mapFrame.src = u.toString();
            mapWarn.classList.add('d-none');
            return;
          }
        } catch (_) {}
        mapWarn.classList.remove('d-none');
      });
    }
  }
});
