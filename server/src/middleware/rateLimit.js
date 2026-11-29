const rateLimit = require('express-rate-limit');

const limiter = (windowMs, max, message, extra = {}) =>
  rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false, message: { message }, ...extra });

// Password guessing: only failed attempts count, so a legitimate user who logs in successfully is never throttled.
exports.loginLimiter = limiter(15 * 60 * 1000, 10, 'Too many failed log-in attempts. Try again in a few minutes', {
  skipSuccessfulRequests: true,
});

// Account creation: successful sign-ups count, which stops scripted mass registration.
exports.registerLimiter = limiter(60 * 60 * 1000, 20, 'Too many sign-ups from this network. Try again later');

// Everything else under /api/auth (refresh runs on every page load, logout, me). Generous so shared school or office
// networks are not affected.
exports.sessionLimiter = limiter(15 * 60 * 1000, 300, 'Too many requests. Try again in a few minutes');
