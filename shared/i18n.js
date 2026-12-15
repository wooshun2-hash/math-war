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
