function readPreference(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function savePreference(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Keep the choice for this visit. */ }
}

export function setupTheme(button, redraw) {
  const root = document.documentElement;
  const key = 'kren-dev-theme';
  const browserColor = document.querySelector('meta[name="theme-color"]');

  function apply(light) {
    root.dataset.theme = light ? 'light' : 'dark';
    button.setAttribute('aria-pressed', String(light));
    button.title = light ? 'Включить тёмную тему' : 'Включить светлую тему';
    browserColor.content = getComputedStyle(root).getPropertyValue('--bg').trim();
    redraw();
  }

  apply(readPreference(key) === 'light');
  button.addEventListener('click', () => {
    apply(root.dataset.theme !== 'light');
    savePreference(key, root.dataset.theme);
  });
}

export function setupScreenWakeLock(input, status) {
  if (typeof navigator.wakeLock?.request !== 'function') {
    input.checked = false;
    input.disabled = true;
    status.textContent = 'Браузер не поддерживает эту настройку';
    return;
  }

  const key = 'kren-dev-keep-awake';
  input.checked = readPreference(key) !== 'off';
  let pageOpen = true;
  let focused = document.hasFocus();
  let sentinel = null;
  let updates = Promise.resolve();

  function wanted() {
    return input.checked && pageOpen && focused && document.visibilityState === 'visible';
  }

  async function updateLock() {
    if (!wanted()) {
      const previous = sentinel;
      sentinel = null;
      status.textContent = '';
      if (previous && !previous.released) await previous.release();
      return;
    }
    if (sentinel && !sentinel.released) return;
    const lock = await navigator.wakeLock.request('screen');
    sentinel = lock;
    status.textContent = '';
    lock.addEventListener('release', () => {
      if (sentinel !== lock) return;
      sentinel = null;
      if (wanted()) status.textContent = 'Система приостановила удержание экрана';
    });
    if (lock.released && wanted()) status.textContent = 'Система приостановила удержание экрана';
  }

  // Serialize native requests and releases if the user switches away during a request.
  function sync() {
    updates = updates.then(updateLock).catch(() => {
      if (wanted()) status.textContent = 'Браузер не разрешил удерживать экран';
    });
  }

  input.addEventListener('change', () => {
    savePreference(key, input.checked ? 'on' : 'off');
    sync();
  });
  document.addEventListener('visibilitychange', () => { focused = document.hasFocus(); sync(); });
  window.addEventListener('focus', () => { focused = true; sync(); });
  window.addEventListener('blur', () => { focused = false; sync(); });
  window.addEventListener('pagehide', () => { pageOpen = false; sync(); });
  window.addEventListener('pageshow', () => { pageOpen = true; focused = document.hasFocus(); sync(); });
  sync();
}
