import { LEVEL_TOLERANCE } from './geometry.mjs';
import { translations } from './translations.mjs';

export function resolveLocale(preferences, choice = 'auto') {
  const manual = Object.hasOwn(translations, choice);
  for (const preference of preferences) {
    if (typeof preference !== 'string' || !preference) continue;
    let tag;
    try { [tag] = Intl.getCanonicalLocales(preference); }
    catch { continue; }

    const [base, scriptOrRegion] = tag.split('-');
    let language = base;
    if (base === 'zh') {
      const traditional = ['Hant', 'TW', 'HK', 'MO'].includes(scriptOrRegion);
      language = traditional ? 'zh-Hant' : 'zh-Hans';
    }
    if (Object.hasOwn(translations, language) && (!manual || choice === language)) return { language, tag };
  }
  const fallback = manual ? choice : 'en';
  return { language: fallback, tag: fallback };
}

export let strings = translations.en;
export let angleFormat;

// Dynamic notices keep their message key so a language change also updates open dialogs.
export function setTextKey(element, key) {
  if (key) element.dataset.i18n = key;
  else delete element.dataset.i18n;
  element.textContent = key ? strings[key] : '';
}

export function localizePage(choice) {
  const { language, tag } = resolveLocale([...(navigator.languages || []), navigator.language], choice);
  angleFormat = new Intl.NumberFormat(tag, {
    minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false
  });
  const catalog = translations[language];
  strings = { ...catalog, guidePlane: catalog.guidePlane.replace('{angle}', angleFormat.format(LEVEL_TOLERANCE) + '°') };
  document.documentElement.lang = language;

  for (const element of document.querySelectorAll('[data-i18n]')) {
    element.textContent = strings[element.dataset.i18n];
  }
  for (const element of document.querySelectorAll('[data-i18n-label]')) {
    element.setAttribute('aria-label', strings[element.dataset.i18nLabel]);
  }
  for (const element of document.querySelectorAll('[data-i18n-title]')) {
    element.title = strings[element.dataset.i18nTitle];
  }
  const appName = strings.brand + ' ' + document.querySelector('.dev-version').textContent;
  document.title = appName + ' — ' + strings.heading;
  document.querySelector('meta[name="apple-mobile-web-app-title"]').content = appName;
  document.querySelector('meta[name="description"]').content = strings.description;
}
