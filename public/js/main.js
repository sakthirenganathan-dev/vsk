'use strict';

document.addEventListener('DOMContentLoaded', () => {
  // Collapse mobile navbar smoothly after clicking a navigation link
  const navCollapse = document.getElementById('vksNavMain');
  if (navCollapse && window.bootstrap) {
    navCollapse.querySelectorAll('a.nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        if (navCollapse.classList.contains('show')) {
          const bsCollapse = window.bootstrap.Collapse.getOrCreateInstance(navCollapse);
          bsCollapse.hide();
        }
      });
    });
  }

  // Persist functional language choice cookie on deliberate switcher click
  document.querySelectorAll('[data-lang-switch]').forEach((link) => {
    link.addEventListener('click', () => {
      const targetLang = link.getAttribute('data-lang-switch');
      if (!targetLang) return;
      const securePart = window.location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `vks_lang=${encodeURIComponent(targetLang)}; Path=/; Max-Age=31536000; SameSite=Lax${securePart}`;
    });
  });
});
