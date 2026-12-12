// services/monitorService.js — background watcher (runs inside the backend process)
//  • detects crashed / lost processes (also after the worker itself restarted)
//  • notifies the owner (in-app + Telegram DM)
//  • auto-restarts (max 3 times per 10 minutes) when enabled
//  • performs Pro "scheduled restarts"
const { redis, safeGet } = require('../db/redis');
const projectSvc = require('./projectService');
const planSvc = require('./planService');
const notifSvc = require('./notificationService');
const worker = require('./workerClient');
const lifecycle = require('./lifecycleService');
const tg = require('./telegramApi');

const INTERVAL_MS = 60 * 1000;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_AUTO_RESTARTS = 3;
const attempts = new Map(); // projectId -> [timestamps]

function allowAttempt(id) {
  const now = Date.now();
  const recent = (attempts.get(id) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_AUTO_RESTARTS) {
    attempts.set(id, recent);
    return false;
  }
  recent.push(now);
  attempts.set(id, recent);
  return true;
}

async function alert(p, title, body) {
  await notifSvc.send(p.ownerId, { type: 'bot', title, body, link: `/hosting/${p.id}` });
  await tg.sendMessage(p.ownerId, `<b>${tg.esc(title)}</b>\n${tg.esc(body)}`, {
    reply_markup: tg.openAppMarkup('Open bot'),
  });
}

async function checkProject(p) {
  const info = await worker.getInfo(p.id);
  if (!info) return; // worker unreachable: don't guess, try next round
  if (info.deploying) return;

  if (info.running) {
    if (p.status !== 'running' || p.crashAlerted) {
      await projectSvc.updateProject(p.id, { status: 'running', crashAlerted: false });
    }

    // Pro feature: scheduled restart
    const hours = Number(p.scheduledRestartHours) || 0;
    if (hours > 0 && p.lastStartedAt) {
      const plan = await planSvc.getUserPlan(p.ownerId);
      if (plan.scheduledRestart && Date.now() - new Date(p.lastStartedAt).getTime() > hours * 3600 * 1000) {
        const r = await lifecycle.run(p, 'restart');
        if (r.ok) {
          await projectSvc.updateProject(p.id, {
            status: 'deploying',
            lastStartedAt: new Date().toISOString(),
            restartCount: (p.restartCount || 0) + 1,
          });
        }
      }
    }
    return;
  }

  // Marked running/deploying but the worker has no such process: it crashed or
  // the worker restarted.
  // Alert once per crash episode (cleared when we next see it running), so a
  // crash loop doesn't spam the owner — and a status flip done elsewhere
  // (e.g. the user opening the page) can't swallow the alert.
  if (!p.crashAlerted) {
    await projectSvc.updateProject(p.id, { status: 'crashed', crashAlerted: true });
    await alert(p, `⚠️ ${p.name} stopped`, 'Your bot is no longer running. Check the Logs tab for the reason.');
  } else if (p.status !== 'crashed') {
    await projectSvc.updateProject(p.id, { status: 'crashed' });
  }
  if (p.autoRestart === false) return;

  if (allowAttempt(p.id)) {
    const r = await lifecycle.run(p, 'start');
    if (r.ok) {
      await projectSvc.updateProject(p.id, {
        status: 'deploying',
        lastStartedAt: new Date().toISOString(),
        restartCount: (p.restartCount || 0) + 1,
      });
    }
  } else {
    // 3 restarts within 10 minutes and it still dies: stop trying, tell the owner
    await projectSvc.updateProject(p.id, { autoRestart: false });
    await alert(
      p,
      `🛑 ${p.name} keeps crashing`,
      'Auto-restart was turned off after 3 failed attempts. Fix the error in Logs, then press Start.'
    );
  }
}

async function tick() {
  try {
    let cursor = '0';
    do {
      const [next, batch] = await redis.scan(cursor, { match: 'project:*', count: 200 });
      cursor = String(next);
      for (const k of batch || []) {
        if (k.split(':').length !== 2) continue;
        const p = await safeGet(k);
        if (!p || !['running', 'deploying', 'crashed'].includes(p.status)) continue;
        try {
          await checkProject(p);
        } catch (e) {
          console.error('[monitor] project failed', p.id, e.message);
        }
      }
    } while (cursor !== '0');
  } catch (e) {
    console.error('[monitor] tick failed', e.message);
  }
}

function start() {
  setTimeout(tick, 20000); // give the worker a moment after a deploy
  return setInterval(tick, INTERVAL_MS).unref();
}

module.exports = { start, tick, allowAttempt };
