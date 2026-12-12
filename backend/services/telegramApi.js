// services/telegramApi.js — thin Telegram Bot API client (no dependencies)
const env = require('../config/env');

async function call(method, payload = {}) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.telegram.botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) console.error(`[telegram] ${method} failed:`, data.description || res.status);
    return data;
  } catch (e) {
    console.error(`[telegram] ${method} error:`, e.message);
    return { ok: false, description: e.message };
  }
}

// Validate somebody else's bot token. The token is only used for this one
// request and is never logged or stored.
async function getMe(token) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) return { ok: false, error: data.description || 'Telegram rejected this token' };
    return { ok: true, bot: { id: data.result.id, username: data.result.username, name: data.result.first_name } };
  } catch {
    return { ok: false, error: 'Could not reach Telegram, try again' };
  }
}

const sendMessage = (chatId, text, extra = {}) =>
  call('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });

// Inline button that opens the Mini App (Telegram requires https)
function openAppMarkup(label = '🚀 Open StackPilot') {
  if (!env.webAppUrl.startsWith('https://')) return undefined;
  return { inline_keyboard: [[{ text: label, web_app: { url: env.webAppUrl } }]] };
}

// Wire the bot up on boot: webhook + the menu button next to the chat input
async function setup() {
  if (env.webAppUrl.startsWith('https://')) {
    await call('setChatMenuButton', {
      menu_button: { type: 'web_app', text: 'Open App', web_app: { url: env.webAppUrl } },
    });
  } else {
    console.warn('[telegram] WEBAPP_URL not set (https required) — menu button not configured');
  }
  if (env.publicBackendUrl && env.webhookSecret) {
    const r = await call('setWebhook', {
      url: `${env.publicBackendUrl}/telegram/webhook`,
      secret_token: env.webhookSecret,
      allowed_updates: ['message'],
      drop_pending_updates: true,
    });
    if (r.ok) console.log('[telegram] webhook set');
    await call('setMyCommands', {
      commands: [
        { command: 'start', description: 'Open StackPilot' },
        { command: 'bots', description: 'Status of your hosted bots' },
        { command: 'help', description: 'What this bot can do' },
      ],
    });
  } else {
    console.warn('[telegram] PUBLIC_BACKEND_URL / TELEGRAM_WEBHOOK_SECRET not set — /start commands disabled');
  }
}

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

module.exports = { getMe, call, sendMessage, openAppMarkup, setup, esc };
