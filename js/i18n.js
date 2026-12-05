/*
 * Language support: English and Hebrew.
 *
 *   I18N.t('key', ...args)  -> text in the current language (strings or functions)
 *   I18N.lang               -> 'en' | 'he'
 *   I18N.set('he')          -> switch: sets <html lang/dir>, re-labels the static page
 *                              and fires a 'langchange' event so generated parts rebuild
 *   data-i18n="key"         -> element's innerHTML comes from the dictionary
 *   data-i18n-attr="placeholder:key aria-label:key2"
 *
 * Direction is set on <html>, and every piece of math (bits, expressions, notation,
 * tables) is pinned left-to-right in CSS, so it reads the same in both languages.
 * This file loads in <head> so the page paints in the right direction at once.
 */
(function (root) {
  'use strict';

  const dict = { en: {}, he: {} };
  const KEY = 'qm-lang';

  function initial() {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'he' || q === 'en') return q;
    try {
      const s = localStorage.getItem(KEY);
      if (s === 'he' || s === 'en') return s;
    } catch (e) {}
    return (navigator.language || '').toLowerCase().startsWith('he') ? 'he' : 'en';
  }

  let lang = initial();

  function setDocDir() {
    const h = document.documentElement;
    h.lang = lang;
    h.dir = lang === 'he' ? 'rtl' : 'ltr';
  }
  setDocDir();

  function t(key, ...args) {
    let v = dict[lang][key];
    if (v === undefined) v = dict.en[key];
    if (v === undefined) return key;
    return typeof v === 'function' ? v(...args) : v;
  }

  function add(l, obj) {
    Object.assign(dict[l], obj);
  }

  function applyStatic(scope) {
    const s = scope || document;
    s.querySelectorAll('[data-i18n]').forEach((el) => (el.innerHTML = t(el.dataset.i18n)));
    s.querySelectorAll('[data-i18n-attr]').forEach((el) => {
      el.dataset.i18nAttr.split(/\s+/).forEach((pair) => {
        const i = pair.indexOf(':');
        if (i > 0) el.setAttribute(pair.slice(0, i), t(pair.slice(i + 1)));
      });
    });
    document.title = t('page.title');
  }

  function set(l) {
    if (l !== 'en' && l !== 'he') return;
    const changed = l !== lang;
    lang = l;
    try {
      localStorage.setItem(KEY, l);
    } catch (e) {}
    // keep a shared ?lang= link in step, so a reload doesn't undo the switch
    const u = new URL(location.href);
    if (u.searchParams.has('lang') && u.searchParams.get('lang') !== l) {
      u.searchParams.set('lang', l);
      history.replaceState(history.state, '', u);
    }
    setDocDir();
    applyStatic();
    if (changed) document.dispatchEvent(new CustomEvent('langchange', { detail: { lang: l } }));
  }

  root.I18N = {
    t,
    add,
    set,
    applyStatic,
    get lang() {
      return lang;
    },
  };
})(window);
