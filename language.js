/**
 * Tiny translation layer for StudioPanels.
 * English is the default; Italian is a complete alternative.
 *
 * HTML attributes:
 *   data-i18n              -> textContent
 *   data-i18n-placeholder  -> placeholder
 *   data-i18n-aria-label   -> aria-label
 *   data-i18n-title        -> title
 *   data-i18n-content      -> meta content
 */
(function (root) {
  "use strict";

  const dictionaries = root.StudioPanelsTranslations || { en: {}, it: {} };
  const storageKey = "studiopanels-language-v1";
  const supported = Object.keys(dictionaries);
  const missing = new Set();

  function initialLocale() {
    const fromUrl = new URLSearchParams(root.location.search).get("lang");
    if (supported.includes(fromUrl)) return fromUrl;
    try {
      const saved = root.localStorage.getItem(storageKey);
      if (supported.includes(saved)) return saved;
    } catch { /* Storage is optional. */ }
    return "en";
  }

  let locale = initialLocale();

  function t(key, vars) {
    const table = dictionaries[locale] || {};
    let text = table[key];
    if (text === undefined && locale !== "en") text = dictionaries.en[key];
    if (text === undefined) {
      if (!missing.has(key)) {
        missing.add(key);
        if (root.console && console.warn) console.warn("Missing translation:", key);
      }
      return key;
    }
    if (vars) {
      for (const [name, value] of Object.entries(vars)) {
        text = text.replaceAll("{" + name + "}", String(value));
      }
    }
    return text;
  }

  function applyDocument(doc = root.document) {
    doc.querySelectorAll("[data-i18n]").forEach(node => { node.textContent = t(node.dataset.i18n); });
    doc.querySelectorAll("[data-i18n-placeholder]").forEach(node => {
      node.placeholder = t(node.dataset.i18nPlaceholder);
    });
    doc.querySelectorAll("[data-i18n-aria-label]").forEach(node => {
      node.setAttribute("aria-label", t(node.dataset.i18nAriaLabel));
    });
    doc.querySelectorAll("[data-i18n-title]").forEach(node => {
      node.setAttribute("title", t(node.dataset.i18nTitle));
    });
    doc.querySelectorAll("[data-i18n-content]").forEach(node => {
      node.setAttribute("content", t(node.dataset.i18nContent));
    });
    doc.documentElement.lang = locale;
    doc.title = t("meta.title");
  }

  function setLocale(next) {
    if (!supported.includes(next) || next === locale) return locale;
    locale = next;
    try { root.localStorage.setItem(storageKey, locale); } catch { /* Storage is optional. */ }
    applyDocument();
    root.dispatchEvent(new root.CustomEvent("languagechange", { detail: { locale } }));
    return locale;
  }

  root.I18n = {
    t,
    locale: () => locale,
    setLocale,
    locales: () => supported.slice(),
    applyDocument,
    missing: () => [...missing],
    // Lowercase label used in aria descriptions ("the wall panel").
    typeName: type => t("type." + type).toLowerCase(),
  };

  applyDocument();
})(globalThis);
