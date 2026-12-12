# StackPilot — setup (Telegram Mini App)

## 1. Create the Telegram bot
1. In Telegram open @BotFather -> /newbot -> copy the **token**.
2. Your Telegram numeric ID (for admin): message @userinfobot.

## 2. Services you need
- **Upstash Redis** (free tier, 256MB): copy REST URL + REST token. ALL data lives here:
  accounts, bot files, deploy snapshots, backups, API profiles. Redeploys never lose it.
- **Render** (free plan works): New -> Blueprint -> this repo (reads render.yaml: backend, worker, frontend).
  Free web services sleep after ~15 min without traffic. Point an uptime pinger at
  `https://<backend>/health` AND `https://<worker>/health` (every 5-10 min).
- **ENCRYPTION_KEY**: generate once and keep it safe. Saved API keys are encrypted with it.
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
  If you lose it, saved API keys can't be decrypted (you'd re-enter them).

## 3. Environment variables
Backend: TELEGRAM_BOT_TOKEN, ADMIN_TELEGRAM_IDS, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, ENCRYPTION_KEY,
FRONTEND_ORIGIN (frontend URL), WEBAPP_URL (frontend URL), PUBLIC_BACKEND_URL (backend URL),
TELEGRAM_WEBHOOK_SECRET (any long random string), WORKER_URL, WORKER_SECRET.
Worker: WORKER_SECRET (same as backend), BACKEND_URL.
(No disks needed. The worker keeps a temporary local copy of each bot and re-downloads it on every start.)
Frontend: VITE_API_URL (backend URL).

On boot the backend automatically: sets the webhook, adds the "Open App" menu button, and registers /start /bots /help.
(Manual alternative in BotFather: /setmenubutton -> choose bot -> paste frontend URL.)

## 4. First run
1. Open your bot in Telegram -> /start -> tap "Open StackPilot".
2. Bots -> New bot -> choose "Starter: Echo bot" -> Create.
3. Env tab: add BOT_TOKEN (a second bot's token from BotFather) -> Save.
4. Press Start -> watch Logs. Message that second bot: it echoes.

## What's where
- **API Console** (API tab): paste an API's OpenAPI JSON or a docs URL, add its base URL and key,
  then pick an endpoint, fill in IDs/params and send. Save requests you reuse. Keys are encrypted,
  never shown again, and removed on request.
- **Page HTML Fetcher** (Tools): paste a page link, get its HTML, visible text, title and links.
  Follows redirects; every hop is checked against the private-network block.
- **Raw request sender** (API Console > link): one-off requests without a saved profile.

## Checks
- backend/: npm install && npm test
- frontend/: npm install && npm run build

## Upstash limits to know
- Free plan: 256MB storage and a monthly command quota. Each project file is one hash field;
  a zip upload or rollback writes many fields in batches, so a big project uses many commands.
- A single file over 512KB can't be stored (it's refused with a clear message). Keep bot assets small.
- Deploy history keeps the last 10 snapshots per project and backups are capped by plan, so
  big projects use the most storage. Delete old backups if you hit the 256MB limit.

## Isolation: Docker runner (recommended before letting strangers host bots)
Render can't run Docker, so on Render the worker uses the **process** runner
(scrubbed env, command allow-list, memory cap) — fine for YOUR OWN bots, not a
security boundary for strangers.

For public use, run the worker on a VPS with Docker installed:
1. `cd worker && npm install`
2. Start it with: `RUNNER=docker WORKER_SECRET=... BACKEND_URL=https://your-backend PORT=4000 node worker.js`
   (use pm2 or systemd to keep it alive; put it behind HTTPS, e.g. Caddy)
3. Point the backend's `WORKER_URL` at it.
Each bot then runs in its own container: memory cap (`BOT_MAX_MEMORY_MB`, default 256),
CPU cap (`BOT_CPUS`, default 0.5), 256 processes max, all Linux capabilities dropped,
no-new-privileges, non-root user, and only its own project folder mounted.
Images: `NODE_IMAGE` (default node:20-slim), `PYTHON_IMAGE` (default python:3.12-slim).
The Docker runner has NOT been run in the environment where this was written — test it
with the Echo template first.

## Python bots
On the process runner, Python bots need `python3` on the worker machine
(check in a Render shell: `python3 --version`). The Docker runner brings its own Python.
