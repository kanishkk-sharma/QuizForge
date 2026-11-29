const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const signAccess = (u) =>
  jwt.sign({ id: u._id, role: u.role }, process.env.JWT_ACCESS_SECRET, {
    expiresIn: process.env.ACCESS_TOKEN_EXPIRES || '15m',
  });

const refreshDays = () => Number(process.env.REFRESH_TOKEN_DAYS) || 7;

const signRefresh = (u) =>
  jwt.sign({ id: u._id, jti: crypto.randomUUID() }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: `${refreshDays()}d`,
  });

// Only a SHA-256 hash of each refresh token is stored in the database.
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

const cookieBase = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production' || process.env.COOKIE_SAMESITE === 'none',
  sameSite: process.env.COOKIE_SAMESITE || 'lax',
  path: '/api/auth',
});
const cookieOptions = () => ({ ...cookieBase(), maxAge: refreshDays() * 24 * 60 * 60 * 1000 });

const refreshExpiryCutoff = () => new Date(Date.now() - refreshDays() * 24 * 60 * 60 * 1000);

module.exports = { signAccess, signRefresh, hashToken, cookieOptions, cookieBase, refreshExpiryCutoff };
