// Shared client/server lightweight bilingual helper (KO / EN)
export function detectLang() {
  if (typeof window === 'undefined') return 'ko';
  if (window.location.pathname === '/en' || window.location.pathname.startsWith('/en/')) {
    return 'en';
  }
  const q = new URLSearchParams(window.location.search).get('lang');
  if (q === 'en') return 'en';
  if (q === 'ko') return 'ko';
  if (typeof document !== 'undefined' && document.documentElement?.lang === 'en') {
    return 'en';
  }
  return 'ko';
}

export const LANG = detectLang();
export const IS_EN = LANG === 'en';

export function L(ko, en, lang = LANG) {
  return lang === 'en' ? en : ko;
}

export function withLangPrefix(path, lang = LANG) {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (lang === 'en') {
    if (clean === '/' || clean === '/index.html') return '/en/';
    if (clean.startsWith('/en/')) return clean;
    return `/en${clean}`;
  }
  return clean.replace(/^\/en(?=\/|$)/, '') || '/';
}

// Static page copy: Korean lives in the HTML, English sits next to it in data-en
// (data-en-placeholder / data-en-href / data-en-value for attributes), so markup changes can't shift labels.
export function applyStaticI18n(root = document) {
  if (!IS_EN) return;
  document.documentElement.lang = 'en';
  for (const el of root.querySelectorAll('[data-en]')) el.textContent = el.dataset.en;
  for (const el of root.querySelectorAll('[data-en-placeholder]')) el.placeholder = el.dataset.enPlaceholder;
  for (const el of root.querySelectorAll('[data-en-href]')) el.setAttribute('href', el.dataset.enHref);
  for (const el of root.querySelectorAll('[data-en-value]')) el.value = el.dataset.enValue;
}
