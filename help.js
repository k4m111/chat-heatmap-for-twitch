const apply = (pref) => {
  globalThis.CHM_I18N.setLang(pref);
  const l = globalThis.CHM_I18N.lang; document.documentElement.lang = l;
  const h = location.hash.replace('#', ''); if (h) { const el = document.getElementById(l === 'en' ? h + '-en' : h); if (el) el.scrollIntoView(); }
};
chrome.storage.local.get('lang', (o) => apply(o.lang || 'auto'));
document.getElementById('toJa').addEventListener('click', () => apply('ja'));
document.getElementById('toEn').addEventListener('click', () => apply('en'));
