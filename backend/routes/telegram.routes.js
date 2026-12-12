// routes/telegram.routes.js — the launcher bot's webhook (/start, /bots, /help)
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const env = require('../config/env');
const tg = require('../services/telegramApi');
const projectSvc = require('../services/projectService');

const ICON = { running: '🟢', deploying: '🟡', crashed: '🔴', stopped: '⚪' };

function secretOk(given) {
  if (!env.webhookSecret || typeof given !== 'string') return false; // fail closed
  const a = Buffer.from(given);
  const b = Buffer.from(env.webhookSecret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handleMessage(msg) {
  const chatId = msg.chat?.id;
  const from = msg.from;
  if (!chatId || !from || msg.chat.type !== 'private') return; // DMs only
  const cmd = (msg.text || '').trim().split(/[\s@]/)[0].toLowerCase();

  if (cmd === '/start') {
    await tg.sendMessage(
      chatId,
      `👋 <b>Welcome to StackPilot</b>\n\nHost your Telegram bots, edit files, read logs and use developer tools — all inside Telegram.`,
      { reply_markup: tg.openAppMarkup() }
    );
  } else if (cmd === '/bots') {
    const list = await projectSvc.listProjects(from.id);
    if (!list.length) {
      await tg.sendMessage(chatId, 'You have no hosted bots yet. Open the app to create one.', {
        reply_markup: tg.openAppMarkup('➕ Create a bot'),
      });
      return;
    }
    const lines = list.map((p) => `${ICON[p.status] || '⚪'} <b>${tg.esc(p.name)}</b> — ${p.status}`);
    await tg.sendMessage(chatId, lines.join('\n'), { reply_markup: tg.openAppMarkup('Manage bots') });
  } else if (cmd === '/help') {
    await tg.sendMessage(
      chatId,
      '/start — open the app\n/bots — status of your hosted bots\n\nYou also get a message here when one of your bots crashes.',
      { reply_markup: tg.openAppMarkup() }
    );
  }
}

router.post('/webhook', express.json({ limit: '100kb' }), (req, res) => {
  if (!secretOk(req.header('X-Telegram-Bot-Api-Secret-Token'))) {
    return res.status(401).json({ ok: false });
  }
  res.json({ ok: true }); // answer fast; Telegram retries on slow responses
  const msg = req.body && req.body.message;
  if (msg) handleMessage(msg).catch((e) => console.error('[telegram] handler error', e.message));
});

module.exports = router;
