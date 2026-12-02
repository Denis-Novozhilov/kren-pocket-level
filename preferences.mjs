import { strings, setTextKey } from './i18n.mjs';

function readPreference(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function savePreference(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Keep the choice for this visit. */ }
}

export function setupLanguagePicker(form, onChange) {
  const key = 'kren-dev-language';
  const buttons = [...form.querySelectorAll('button[value]')];
  const saved = readPreference(key);
  const initial = saved === 'en' ? 'en' : 'auto';
  if (saved !== null && saved !== initial) savePreference(key, initial);
  function markSelected(value) {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.value === value));
  }
  markSelected(initial);
  form.addEventListener('submit', event => {
    const button = event.submitter;
    if (!buttons.includes(button)) return;
    savePreference(key, button.value);
    markSelected(button.value);
    onChange(button.value);
  });
  return initial;
}

export function setupTheme(button, redraw) {
  const root = document.documentElement;
  const key = 'kren-dev-theme';
  const browserColor = document.querySelector('meta[name="theme-color"]');

  function apply(light) {
    root.dataset.theme = light ? 'light' : 'dark';
    button.setAttribute('aria-pressed', String(light));
    button.dataset.i18nTitle = light ? 'themeDark' : 'themeLight';
    button.title = strings[button.dataset.i18nTitle];
    browserColor.content = getComputedStyle(root).getPropertyValue('--bg').trim();
    redraw();
  }

  apply(readPreference(key) === 'light');
  button.addEventListener('click', () => {
    apply(root.dataset.theme !== 'light');
    savePreference(key, root.dataset.theme);
  });
}

// A visible page can lose focus, and pagehide can precede visibilitychange.
export function observeForeground(onChange) {
  let pageOpen = true;
  let previous;
  function update(focused = document.hasFocus()) {
    const active = pageOpen && focused && !document.hidden;
    if (active === previous) return;
    previous = active;
    onChange(active);
  }
  window.addEventListener('blur', () => update(false));
  window.addEventListener('focus', () => update(true));
  document.addEventListener('visibilitychange', () => update());
  window.addEventListener('pagehide', () => { pageOpen = false; update(); });
  window.addEventListener('pageshow', () => { pageOpen = true; update(); });
  update();
}

export function setupScreenWakeLock(input, status) {
  if (typeof navigator.wakeLock?.request !== 'function') {
    input.checked = false;
    input.disabled = true;
    setTextKey(status, 'wakeUnsupported');
    return;
  }

  const key = 'kren-dev-keep-awake';
  input.checked = readPreference(key) !== 'off';
  let foreground = false;
  let sentinel = null;
  let updates = Promise.resolve();

  function wanted() {
    return input.checked && foreground;
  }

  async function updateLock() {
    if (!wanted()) {
      const previous = sentinel;
      sentinel = null;
      setTextKey(status, null);
      if (previous && !previous.released) await previous.release();
      return;
    }
    if (sentinel && !sentinel.released) return;
    const lock = await navigator.wakeLock.request('screen');
    sentinel = lock;
    setTextKey(status, null);
    lock.addEventListener('release', () => {
      if (sentinel !== lock) return;
      sentinel = null;
      if (wanted()) setTextKey(status, 'wakePaused');
    });
    if (lock.released && wanted()) setTextKey(status, 'wakePaused');
  }

  // Serialize native requests and releases if the user switches away during a request.
  function sync() {
    updates = updates.then(updateLock).catch(() => {
      if (wanted()) setTextKey(status, 'wakeDenied');
    });
  }

  input.addEventListener('change', () => {
    savePreference(key, input.checked ? 'on' : 'off');
    sync();
  });
  return active => {
    foreground = active;
    sync();
  };
}
