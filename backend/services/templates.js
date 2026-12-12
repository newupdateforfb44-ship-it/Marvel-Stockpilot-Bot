// services/templates.js — starter bots so a new user can deploy something in one tap
const TEMPLATES = {
  'echo-node': {
    id: 'echo-node',
    name: 'Echo bot (Node.js, no dependencies)',
    runtime: 'node',
    startCommand: 'node index.js',
    installCommand: '',
    mainFile: 'index.js',
    files: {
      'package.json': JSON.stringify(
        { name: 'echo-bot', version: '1.0.0', main: 'index.js', scripts: { start: 'node index.js' } },
        null,
        2
      ),
      'index.js': `// Minimal Telegram bot using long polling — no npm packages needed.
// Add BOT_TOKEN (from @BotFather) in the Env tab, then press Start.
const TOKEN = process.env.BOT_TOKEN;
if (!TOKEN) {
  console.error('BOT_TOKEN is not set. Add it in the Env tab, then restart.');
  process.exit(1);
}
const API = 'https://api.telegram.org/bot' + TOKEN;

async function call(method, body) {
  const res = await fetch(API + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  return res.json();
}

async function main() {
  const me = await call('getMe');
  if (!me.ok) {
    console.error('Invalid BOT_TOKEN:', me.description);
    process.exit(1);
  }
  console.log('Bot started as @' + me.result.username);
  await call('deleteWebhook'); // long polling can't run while a webhook is set

  let offset = 0;
  for (;;) {
    try {
      const r = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] });
      if (!r.ok) {
        console.error('getUpdates failed:', r.description);
        await new Promise((s) => setTimeout(s, 5000));
        continue;
      }
      for (const u of r.result) {
        offset = u.update_id + 1;
        const m = u.message;
        if (!m || !m.text) continue;
        const reply = m.text.startsWith('/start')
          ? 'Hello! I am running on StackPilot. Send me anything and I will echo it.'
          : m.text;
        await call('sendMessage', { chat_id: m.chat.id, text: reply });
      }
    } catch (e) {
      console.error('Loop error:', e.message);
      await new Promise((s) => setTimeout(s, 5000));
    }
  }
}

main();
`,
    },
  },
};


// ---- shared Node helper (long polling, no dependencies) ----
const NODE_BOOT = `const TOKEN = process.env.BOT_TOKEN;
if (!TOKEN) {
  console.error('BOT_TOKEN is not set. Add it in the Env tab, then restart.');
  process.exit(1);
}
const API = 'https://api.telegram.org/bot' + TOKEN;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, body) {
  const res = await fetch(API + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  return res.json();
}
`;

TEMPLATES['menu-node'] = {
  id: 'menu-node',
  name: 'Menu bot with buttons (Node.js)',
  runtime: 'node',
  startCommand: 'node index.js',
  installCommand: '',
  mainFile: 'index.js',
  files: {
    'package.json': JSON.stringify({ name: 'menu-bot', version: '1.0.0', main: 'index.js' }, null, 2),
    'index.js': `// Commands + inline-button menu. Add BOT_TOKEN in the Env tab, then Start.
${NODE_BOOT}
const MENU = {
  inline_keyboard: [
    [{ text: 'ℹ️ About', callback_data: 'about' }, { text: '🏓 Ping', callback_data: 'ping' }],
    [{ text: '🌐 Open website', url: 'https://telegram.org' }],
  ],
};

async function onMessage(m) {
  const text = (m.text || '').trim();
  if (text.startsWith('/start') || text.startsWith('/menu')) {
    return call('sendMessage', { chat_id: m.chat.id, text: 'Choose an option:', reply_markup: MENU });
  }
  if (text.startsWith('/help')) {
    return call('sendMessage', { chat_id: m.chat.id, text: '/menu - show the menu\\n/ping - check I am alive' });
  }
  if (text.startsWith('/ping')) return call('sendMessage', { chat_id: m.chat.id, text: 'pong 🏓' });
}

async function onCallback(q) {
  const replies = { about: 'This bot runs on StackPilot.', ping: 'pong 🏓' };
  await call('answerCallbackQuery', { callback_query_id: q.id });
  await call('sendMessage', { chat_id: q.message.chat.id, text: replies[q.data] || 'Unknown option' });
}

async function main() {
  const me = await call('getMe');
  if (!me.ok) { console.error('Invalid BOT_TOKEN:', me.description); process.exit(1); }
  console.log('Menu bot started as @' + me.result.username);
  await call('deleteWebhook');
  let offset = 0;
  for (;;) {
    try {
      const r = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] });
      if (!r.ok) { console.error('getUpdates failed:', r.description); await sleep(5000); continue; }
      for (const u of r.result) {
        offset = u.update_id + 1;
        if (u.message) await onMessage(u.message);
        else if (u.callback_query) await onCallback(u.callback_query);
      }
    } catch (e) { console.error('Loop error:', e.message); await sleep(5000); }
  }
}
main();
`,
  },
};

TEMPLATES['notifier-node'] = {
  id: 'notifier-node',
  name: 'Scheduled notifier (Node.js)',
  runtime: 'node',
  startCommand: 'node index.js',
  installCommand: '',
  mainFile: 'index.js',
  files: {
    'package.json': JSON.stringify({ name: 'notifier-bot', version: '1.0.0', main: 'index.js' }, null, 2),
    'index.js': `// Sends MESSAGE to CHAT_ID every INTERVAL_MINUTES.
// Env tab: BOT_TOKEN (required), CHAT_ID (required: message the bot, then open
// https://api.telegram.org/bot<TOKEN>/getUpdates to find your id),
// MESSAGE (optional), INTERVAL_MINUTES (optional, default 60).
${NODE_BOOT}
const CHAT_ID = process.env.CHAT_ID;
const MESSAGE = process.env.MESSAGE || '⏰ Scheduled reminder from StackPilot';
const MINUTES = Math.max(1, parseInt(process.env.INTERVAL_MINUTES || '60', 10) || 60);
if (!CHAT_ID) { console.error('CHAT_ID is not set. Add it in the Env tab.'); process.exit(1); }

async function tick() {
  const r = await call('sendMessage', { chat_id: CHAT_ID, text: MESSAGE });
  console.log(r.ok ? 'sent' : 'send failed: ' + r.description);
}
console.log('Notifier running: every ' + MINUTES + ' min');
tick();
setInterval(tick, MINUTES * 60 * 1000);
`,
  },
};

TEMPLATES['echo-python'] = {
  id: 'echo-python',
  name: 'Echo bot (Python, standard library only)',
  runtime: 'python',
  startCommand: 'python3 main.py',
  installCommand: '',
  mainFile: 'main.py',
  files: {
    'requirements.txt': '',
    'main.py': `# Echo bot using only the Python standard library.
# Add BOT_TOKEN in the Env tab, then press Start.
import json, os, sys, time, urllib.request

TOKEN = os.environ.get("BOT_TOKEN")
if not TOKEN:
    print("BOT_TOKEN is not set. Add it in the Env tab, then restart.", flush=True)
    sys.exit(1)
API = "https://api.telegram.org/bot" + TOKEN


def call(method, body=None):
    req = urllib.request.Request(
        API + "/" + method,
        data=json.dumps(body or {}).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.load(r)


me = call("getMe")
if not me.get("ok"):
    print("Invalid BOT_TOKEN:", me.get("description"), flush=True)
    sys.exit(1)
print("Bot started as @" + me["result"]["username"], flush=True)
call("deleteWebhook")

offset = 0
while True:
    try:
        r = call("getUpdates", {"offset": offset, "timeout": 25, "allowed_updates": ["message"]})
        for u in r.get("result", []):
            offset = u["update_id"] + 1
            m = u.get("message") or {}
            text = m.get("text")
            if not text:
                continue
            reply = "Hello! I run on StackPilot (Python)." if text.startswith("/start") else text
            call("sendMessage", {"chat_id": m["chat"]["id"], "text": reply})
    except Exception as e:
        print("Loop error:", e, flush=True)
        time.sleep(5)
`,
  },
};

const list = () => Object.values(TEMPLATES).map(({ id, name, runtime }) => ({ id, name, runtime }));
const get = (id) => TEMPLATES[id] || null;

module.exports = { list, get };
