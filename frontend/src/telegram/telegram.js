// telegram/telegram.js — WebApp SDK wrapper
let tg = null;

export function initTelegram() {
  tg = window.Telegram?.WebApp || null;
  if (!tg) {
    console.warn('[telegram] Not running inside Telegram — fallback mode');
    return;
  }
  tg.ready();
  tg.expand();
  try {
    tg.setHeaderColor('secondary_bg_color');
    tg.setBackgroundColor('bg_color');
  } catch (e) {
    /* older clients */
  }
}

export function getTelegram() {
  return tg || window.Telegram?.WebApp || null;
}

export function getInitData() {
  return getTelegram()?.initData || '';
}

export function getTelegramUser() {
  return getTelegram()?.initDataUnsafe?.user || null;
}

export function isInTelegram() {
  return !!getTelegram()?.initData;
}

export function haptic(type = 'light') {
  const t = getTelegram();
  if (!t?.HapticFeedback) return;
  try {
    if (type === 'success' || type === 'error' || type === 'warning') {
      t.HapticFeedback.notificationOccurred(type);
    } else {
      t.HapticFeedback.impactOccurred(type);
    }
  } catch (e) {
    /* silent */
  }
}

let backHandler = null;

export function showBackButton(visible, onClick) {
  const t = getTelegram();
  if (!t?.BackButton) return;
  // Always detach the previous handler; otherwise each route change stacks
  // another one and a single tap fires navigate(-1) several times.
  if (backHandler) {
    try { t.BackButton.offClick(backHandler); } catch (e) { /* older clients */ }
    backHandler = null;
  }
  if (visible) {
    if (onClick) {
      backHandler = onClick;
      t.BackButton.onClick(backHandler);
    }
    t.BackButton.show();
  } else {
    t.BackButton.hide();
  }
}

export function getThemeParams() {
  return getTelegram()?.themeParams || {};
}

export function applyTelegramTheme() {
  const t = getTelegram();
  if (!t) return;
  const root = document.documentElement;
  const p = t.themeParams || {};
  const map = {
    '--tg-bg': p.bg_color,
    '--tg-secondary-bg': p.secondary_bg_color,
    '--tg-text': p.text_color,
    '--tg-hint': p.hint_color,
    '--tg-link': p.link_color,
    '--tg-button': p.button_color,
    '--tg-button-text': p.button_text_color,
  };
  Object.entries(map).forEach(([k, v]) => {
    if (v) root.style.setProperty(k, v);
  });
  root.dataset.tgTheme = t.colorScheme || 'dark';
}
