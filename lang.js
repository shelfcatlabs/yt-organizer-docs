(function () {
  'use strict';
  function detectLang() {
    try {
      const p = new URLSearchParams(window.location.search).get('lang');
      if (p === 'ja' || p === 'en') return p;
      const saved = window.localStorage.getItem('ytpl_docs_lang');
      if (saved === 'ja' || saved === 'en') return saved;
    } catch (_e) {}
    const nav = String((navigator && navigator.language) || 'en').toLowerCase();
    return nav.startsWith('ja') ? 'ja' : 'en';
  }
  function applyLang(lang) {
    const l = lang === 'ja' ? 'ja' : 'en';
    document.documentElement.setAttribute('data-active-lang', l);
    document.documentElement.lang = l;
    try { window.localStorage.setItem('ytpl_docs_lang', l); } catch (_e) {}
    document.querySelectorAll('[data-set-lang]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-set-lang') === l);
    });
  }
  function scrollToHashTarget() {
    const raw = window.location.hash;
    if (!raw || raw.length < 2) return;
    try {
      const id = decodeURIComponent(raw.slice(1));
      const el = document.getElementById(id);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    } catch (_e) {}
  }
  document.addEventListener('DOMContentLoaded', () => {
    applyLang(detectLang());
    scrollToHashTarget();
    window.addEventListener('hashchange', scrollToHashTarget);
    document.querySelectorAll('[data-set-lang]').forEach((btn) => {
      btn.addEventListener('click', () => applyLang(btn.getAttribute('data-set-lang')));
    });
  });
})();
