# StackPilot — fixes applied

Backend: added missing deps (multer, adm-zip); mounted all routes; added notifications + internal (worker archive) routes; trust proxy; constant-time initData check; suspended users blocked; admin ids promoted on login; plan limits enforced (bots, weblookup); project create lock; GitHub-style zip root stripped; detect no longer wipes settings; empty-path delete refused; SSRF ranges widened; DNS AAAA check; lifecycle no longer fakes "running"; notification markRead no longer rewrites the list.

Worker: fails closed without WORKER_SECRET; spawn 'error' handled; restart race fixed; logs survive exit; env scrubbed (no worker secrets, no PATH/NODE_OPTIONS override); command allow-list; installs deps (rebuild / first run); pulls files from backend over HTTP (separate Render disks).

Frontend: upload honors VITE_API_URL; Telegram BackButton handler no longer stacks; /hosting/:id and /notifications routed; vitest installed.

Render: set on BOTH services the same WORKER_SECRET; set WORKER_URL on backend; set BACKEND_URL on worker.

Round 2 (found by reading the rest of the code):
- frontend/src/pages/ProjectDetail.jsx in the original zip was cut off mid-JSX -> the whole frontend failed to build. Rewritten (status badge, settings tab, delete, non-blocking errors, polls while deploying).
- Bots page was a "coming next" placeholder (no way to create a bot from the app). Built: list + create.
- Tools directory page + /tools/:id route built; dashboard links fixed (they pointed at pages that don't exist); search works.
- API Lab built (SSRF-safe sender, plan quota) + backend /api/apilab/send.
- SSRF DNS-rebinding closed: requests connect to the IP that was validated (services/safeHttp.js).
- Saving env vars no longer wipes the values you didn't retype.
- Real dashboard data; announcements now reach users (Redis list, no lost writes); admin ids validated; can't suspend/demote yourself.
- Bot status reflects reality (running / deploying / crashed) via the worker.
- FRONTEND_ORIGIN: trailing slash stripped, comma-separated list supported (a trailing "/" breaks CORS).
- Rate limit raised to 300/min per IP (mobile carriers share IPs).

Round 3 (new features):
- Launcher bot: /start opens the Mini App, /bots shows status, menu button auto-configured (webhook, secret-token protected).
- Admin screens in the app: overview, users (plan / role / suspend), announce + notify, audit log.
- Backups: create / restore / delete per bot (limit per plan, automatic safety snapshot before restore).
- Scheduled restart (Pro) and auto-restart on crash (all plans, max 3 per 10 min); crash alerts in-app + Telegram DM.
- Starter template (Echo bot, Node, no dependencies) so a new user can deploy in one tap.
- Account screen with plan + usage meters; dashboard notification bell; memory cap for Node bots on the worker.

Round 4 (your picks 2-8):
- Import from GitHub (Deploys tab): repo link or owner/repo, optional branch, optional token for private repos (never stored). Only github.com hosts are contacted. "Pull latest" re-imports the linked repo. Old files are kept in history; a bad download can't wipe the project.
- Deploy history + one-tap rollback: the last 10 deployments (ZIP, GitHub, restore, rollback) are snapshotted; rolling back restarts the bot if it was running.
- Bot token check: "Check token" next to any *TOKEN env var (also runs automatically after saving) via Telegram getMe; rejects malformed tokens and the StackPilot launcher's own token.
- More templates: Menu bot with buttons (Node), Scheduled notifier (Node), Echo bot (Python). A webhook-bot template was NOT added: bots run on a worker that has no public URL per bot, so webhooks can't reach them (long polling is used instead).
- Isolation: optional Docker runner (RUNNER=docker) with per-bot container limits — see SETUP.md. Untested here. On Render the process runner is still not a security boundary.
- CPU / RAM meter per running bot (live, 5s refresh, Linux /proc based; docker stats in docker mode) + uptime.
- Paste .env: paste a whole file; comments, quotes and `export` handled; invalid lines reported.

Still true:
- The worker is not a real sandbox: run ONE tenant per worker.
- Worker doesn't auto-start bots after Render restarts it; status shows "crashed" until you press Start.
- Render free web services sleep after inactivity, which also stops the bots they run. Use a paid instance for the worker.
- I couldn't run npm install or the servers in my environment: run `npm test` in backend/ and `npm run build` in frontend/ once to confirm.

Round 5 (this round):
- Storage moved to Upstash. Project files, deploy snapshots and backups are stored in Redis, not on local disk, so Render's free plan (no disks) works and redeploys keep everything. render.yaml has no disks.
- Files over 512KB per file are refused (Upstash request size). Binary files are kept byte-for-byte (the worker still gets exact zips).
- API Console (API tab): API profiles with base URL, auth (bearer / custom header / query), keys encrypted with AES-256-GCM (ENCRYPTION_KEY), never returned to the browser. Import OpenAPI JSON from text or URL to get an endpoint list, build requests with path/query/header/body fields, save requests, history (last 30).
- Page HTML Fetcher (Tools): page HTML, visible text, title, links; follows up to 3 redirects, each hop SSRF-checked.
- Backup restore no longer collides with the same-millisecond id.

Not included (needs npm packages this environment couldn't install): real CSS-selector extraction (would need cheerio), and JavaScript-rendered pages (would need a headless browser, too heavy for Render free's memory).
Not verified here: run `npm install && npm test` in backend/, `npm run build` in frontend/, and `npm test` in worker/. The storage and API Console tests run against an in-memory Redis stub; the zip/deploy/backup tests skip without adm-zip.

Round 6 (shop mode on API profiles):
- Shop tab: set up where a site's product list, prices, stock, balance and buy endpoint are (field names, dot paths, JSON buy body with {{id}} and {{qty}}). Works with any site whose API returns JSON.
- Load products, pick one, choose quantity, Buy now. The app checks the price against your balance first: if it's short, nothing is bought and the shortfall is shown. If it's enough, the order is sent once.
- A per-product lock stops a double tap from buying twice.
- Purchase responses (keys, codes, download links) are shown once and never saved to storage or history.
- Not included: pagination of product lists, and automatic buying without a tap.

Round 7 (general tools):
- Website checks: Redirect Tracer (every hop and status), Security Headers (HSTS, CSP, nosniff, clickjacking, referrer and permissions policy, leaked Server/X-Powered-By), SSL Certificate (expiry, issuer, trust). All go through the SSRF guard.
- Coding helpers: Regex Tester, Text Diff, Cron Explainer (with next runs), CSV ↔ JSON, all in the browser.
- Security and keys: Two-Factor Code (TOTP, secret kept in memory only, RFC 6238 checked), Password Generator (crypto random, never stored).
- Troubleshooting: HTTP Status Codes reference, Log Scanner (groups repeated errors, finds stack traces), Contrast Checker (WCAG AA/AAA).

Round 8 (hosting and building tools):
- Website checks: SEO Check (title, description, headings, alt text, canonical, social tags), Sitemap Checker (finds /sitemap.xml, counts URLs, checks a sample for broken links).
- Hosting: DNS Propagation (asks Cloudflare, Google and Quad9 the same question, shows if they agree), Deploy Files (Dockerfile, Procfile, .gitignore, .env.example for Node or Python).
- Creating: Slug & Case, Colour Palette (shades and matching colours), Meta Tag Generator (HTML head with Open Graph and Twitter tags), Robots & Sitemap generator, Test Data (fake-looking rows with example.com emails).

Round 5 (Deploy Advisor, Tools > Hosting):
- Upload a project ZIP, it is scanned with fixed rules (no AI, no outside calls, nothing stored): parts of the project (backend / frontend / worker / static / PHP), framework, build + start commands, runtime version, databases and services needed, and every environment variable the code reads (required vs optional, build-time, what it is, where to get it, Generate button for secrets).
- Warnings: real .env inside the ZIP, secrets written in code (never echoed back), hard-coded port / localhost binding, missing gunicorn, data on local disk, headless browsers, public VITE_ secrets, localhost URLs.
- Pick or type a host (Render, Railway, Vercel, Netlify, Fly.io, Heroku, Koyeb, Cloudflare Pages, GitHub Pages, VPS, cPanel, Docker): verdict per part (great / works with notes / only part fits / not suitable and why), ordered steps, env instructions in the host's format (.env paste, fly secrets, heroku config:set), and ready config files (render.yaml, Procfile, netlify.toml, vercel.json, fly.toml, Dockerfile, nginx, pm2, systemd, GitHub Pages workflow, .htaccess).
- Values typed into the env boxes stay in the browser; only the ZIP is sent. Daily scan quota per plan (free 10, pro 200).
- New: backend/services/deployGuide/*, routes/deployguide.routes.js, frontend tools/DeployAdvisor.jsx, lib/deployAdvisor.js. Tests: backend/tests/deployguide.test.js, frontend src/__tests__/deployAdvisor.test.js.

Round 6 (Deploy Advisor: "Get a fixed ZIP" + more checks):
- New section "Get a fixed ZIP": tick the repairs you want and download a corrected copy of the upload (original untouched, top folder and binary files kept). Auto-fixes: remove node_modules/venv/__pycache__, remove real .env files, add a documented .env.example (names only), add/extend .gitignore, add a missing "start" script, optional Node version pin, use process.env.PORT instead of a fixed port, listen on 0.0.0.0 instead of localhost, add gunicorn/uvicorn to requirements.txt, optional bot keep-alive web port for free Render/Koyeb, and the chosen host's config files (never overwrites yours, adds .generated copy instead).
- Every fixed ZIP gets DEPLOY-NOTES.md: what was changed, what still needs you (re-scanned after the fixes), stack, commands, variable names and the chosen host's steps. Values are never written.
- New checks: front-end reads variables without VITE_/REACT_APP_/NEXT_PUBLIC_ prefix (undefined in the browser), rate limiting without "trust proxy", large files, hard-coded `const PORT = 3000`, SMTP mail on Render free.
- New: POST /api/deployguide/fix, services/deployGuide/fixer.js + zipWriter.js (no dependencies), api.uploadBlob in the front-end client. Same daily quota as scans.
