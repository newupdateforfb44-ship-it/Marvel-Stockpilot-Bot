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
  frontendOrigin: optional('FRONTEND_ORIGIN', 'http://localhost:5173'),

  telegram: {
    botToken: required('TELEGRAM_BOT_TOKEN'),
    adminIds: optional('ADMIN_TELEGRAM_IDS', '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .map(Number),
  },

  redis: {
    url: required('UPSTASH_REDIS_REST_URL'),
    token: required('UPSTASH_REDIS_REST_TOKEN'),
  },
};

env.isProd = env.nodeEnv === 'production';

module.exports = env;
