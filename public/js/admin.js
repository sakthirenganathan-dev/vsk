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
});
