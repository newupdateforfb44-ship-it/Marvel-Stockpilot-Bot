// server.js — the spine
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const { generalLimiter } = require('./middleware/rateLimit');

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: env.isProd ? env.frontendOrigin : true,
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

const server = app.listen(env.port, () => {
  console.log(`[stackpilot] backend live on :${env.port}`);
});

process.on('SIGTERM', () => {
  console.log('[stackpilot] SIGTERM, shutting down graceful');
  server.close(() => process.exit(0));
});

module.exports = app;
