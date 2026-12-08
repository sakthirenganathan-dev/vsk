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
});
