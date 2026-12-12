// config/env.js — loads + validates env vars
require('dotenv').config();

function required(name) {
  const v = process.env[name];
  if (!v) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return v;
}

function optional(name, fallback = '') {
  return process.env[name] || fallback;
}

const env = {
  port: parseInt(optional('PORT', '3000'), 10),
  nodeEnv: optional('NODE_ENV', 'development'),
  // Comma-separated allowed origins; trailing slashes stripped (a trailing "/"
  // makes the browser's Origin header never match and every request fails CORS).
  frontendOrigins: optional('FRONTEND_ORIGIN', 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean),

  telegram: {
    botToken: required('TELEGRAM_BOT_TOKEN'),
    adminIds: optional('ADMIN_TELEGRAM_IDS', '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .map(Number)
      .filter((n) => Number.isFinite(n)),
  },

  // Telegram launcher bot (optional): makes "/start" open the Mini App
  webAppUrl: optional('WEBAPP_URL').replace(/\/+$/, ''),               // https://your-frontend
  publicBackendUrl: optional('PUBLIC_BACKEND_URL').replace(/\/+$/, ''), // https://your-backend
  webhookSecret: optional('TELEGRAM_WEBHOOK_SECRET'),

  // AES-256-GCM key for stored API keys. Required in production.
  // Generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  encryptionKey: optional('ENCRYPTION_KEY', ''),

  redis: {
    url: required('UPSTASH_REDIS_REST_URL'),
    token: required('UPSTASH_REDIS_REST_TOKEN'),
  },
};

env.frontendOrigin = env.frontendOrigins[0];
env.isProd = env.nodeEnv === 'production';
if (env.isProd && !env.encryptionKey) throw new Error('Missing required env var: ENCRYPTION_KEY');

module.exports = env;
