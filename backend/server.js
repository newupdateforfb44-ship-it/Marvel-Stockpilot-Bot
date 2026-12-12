// server.js — the spine
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const { generalLimiter } = require('./middleware/rateLimit');

const app = express();

// Render (and most PaaS) sit behind one proxy hop. Without this every user
// shares the proxy's IP and therefore ONE rate-limit bucket.
app.set('trust proxy', 1);

app.use(helmet());
app.use(
  cors({
    origin: env.isProd ? env.frontendOrigins : true,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(generalLimiter);

app.get('/health', (req, res) => {
  res.json({ ok: true, service: 'stackpilot-backend', ts: Date.now() });
});

app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/dashboard', require('./routes/dashboard.routes'));
app.use('/api/hosting', require('./routes/hosting.routes'));
app.use('/api/tools', require('./routes/tools.routes'));
app.use('/api/weblookup', require('./routes/weblookup.routes'));
app.use('/api/deployguide', require('./routes/deployguide.routes'));
app.use('/api/apilab', require('./routes/apilab.routes'));
app.use('/api/apiconsole', require('./routes/apiconsole.routes'));
app.use('/api/notifications', require('./routes/notifications.routes'));
app.use('/api/account', require('./routes/account.routes'));
app.use('/api/admin', require('./routes/admin.routes'));
// Telegram launcher bot webhook (/start, /bots, /help)
app.use('/telegram', require('./routes/telegram.routes'));
// Worker-only (secret protected) — lets the worker pull project files
app.use('/internal', require('./routes/internal.routes'));

app.use((req, res) => {
  res.status(404).json({ ok: false, error: 'Not found' });
});

app.use((err, req, res, next) => {
  console.error('[error]', err.message);
  res.status(500).json({
    ok: false,
    error: env.isProd ? 'Server error' : err.message,
  });
});

if (require.main === module) {
  const server = app.listen(env.port, () => {
    console.log(`[stackpilot] backend live on :${env.port}`);
    // background jobs: crash alerts, auto-restart, scheduled restarts
    require('./services/monitorService').start();
    // make "/start" and the menu button open the Mini App (best-effort)
    require('./services/telegramApi').setup().catch((e) => console.error('[telegram] setup', e.message));
  });

  process.on('SIGTERM', () => {
    console.log('[stackpilot] SIGTERM, shutting down graceful');
    server.close(() => process.exit(0));
  });
}

module.exports = app;
