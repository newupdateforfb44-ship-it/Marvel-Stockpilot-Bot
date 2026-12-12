// middleware/rateLimit.js — basic limiter
const rateLimit = require('express-rate-limit');

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300, // mobile carriers share IPs (CGNAT) — 120 throttled real users
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many requests' },
});

const sensitiveLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Slow down' },
});

module.exports = { generalLimiter, sensitiveLimiter };
