import { LEVEL_TOLERANCE } from './geometry.mjs';
import { translations } from './translations.mjs';

export function resolveLocale(preferences, choice = 'auto') {
  for (const preference of preferences) {
    if (typeof preference !== 'string' || !preference) continue;
    let tag;
    try { [tag] = Intl.getCanonicalLocales(preference); }
    catch { continue; }

    const [base] = tag.split('-');
    const language = base === 'zh' ? 'zh-Hans' : base;
    if (Object.hasOwn(translations, language) && (choice !== 'en' || language === 'en')) return { language, tag };
    // An unsupported device language uses English, regardless of secondary preferences.
    break;
  }
  return { language: 'en', tag: 'en' };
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
  const preferences = [...(navigator.languages || []), navigator.language];
  const device = resolveLocale(preferences);
  const { language, tag } = choice === 'en' ? resolveLocale(preferences, 'en') : device;
  const deviceName = document.getElementById('device-language-name');
  deviceName.textContent = translations[device.language].nativeName;
  deviceName.lang = device.language;
  angleFormat = new Intl.NumberFormat(tag, {
    minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false
  });
  const catalog = translations[language];
  strings = { ...catalog, guidePlane: catalog.guidePlane.replace('{angle}', angleFormat.format(LEVEL_TOLERANCE) + '°') };
  document.documentElement.lang = language;
  const languageName = document.getElementById('language-name');
  languageName.textContent = catalog.nativeName;
  languageName.lang = language;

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
