const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { AppError, asyncHandler } = require('../utils/helpers');
const { signAccess, signRefresh, hashToken, cookieOptions, cookieBase, refreshExpiryCutoff } = require('../utils/tokens');
const { classifyRefresh, sessionsToEvict, MAX_STORED } = require('../utils/refreshPolicy');

// Compared against when the email is unknown, so "no such account" takes as long as "wrong password".
const DUMMY_HASH = `$2a$12$${'.'.repeat(53)}`;

// Issues a refresh cookie and an access token. Every write is a single atomic update, so concurrent logins,
// refreshes and logouts cannot overwrite each other the way a read-modify-write of the whole array could.
// `evictFrom` (the user's stored entries) is passed on login to cap the number of signed-in devices.
const issueSession = async (user, res, evictFrom = null) => {
  const refresh = signRefresh(user);

  await User.updateOne({ _id: user._id }, { $pull: { refreshTokens: { createdAt: { $lt: refreshExpiryCutoff() } } } });
  if (evictFrom) {
    const drop = sessionsToEvict(evictFrom);
    if (drop.length) await User.updateOne({ _id: user._id }, { $pull: { refreshTokens: { hash: { $in: drop } } } });
  }
  await User.updateOne(
    { _id: user._id },
    { $push: { refreshTokens: { $each: [{ hash: hashToken(refresh), createdAt: new Date(), rotatedAt: null }], $slice: -MAX_STORED } } }
  );

  res.cookie('refreshToken', refresh, cookieOptions());
  return signAccess(user);
};

exports.register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  if (await User.exists({ email })) throw new AppError('An account with this email already exists', 409);
  const user = await User.create({ name, email, password }); // role is always "user"
  const accessToken = await issueSession(user, res);
  res.status(201).json({ user, accessToken });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password +refreshTokens');
  const ok = user ? await user.matches(password) : (await bcrypt.compare(password, DUMMY_HASH), false);
  if (!ok) throw new AppError('Incorrect email or password', 401);
  const accessToken = await issueSession(user, res, user.refreshTokens);
  res.json({ user, accessToken });
});

exports.refresh = asyncHandler(async (req, res) => {
  const token = req.cookies.refreshToken;
  if (!token) throw new AppError('Not logged in', 401);

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
  } catch {
    res.clearCookie('refreshToken', cookieBase());
    throw new AppError('Session expired. Please log in again', 401);
  }

  const user = await User.findById(payload.id).select('+refreshTokens');
  if (!user) throw new AppError('Account no longer exists', 401);

  const hash = hashToken(token);
  const verdict = classifyRefresh(user.refreshTokens.find((e) => e.hash === hash));

  if (verdict === 'unknown') {
    res.clearCookie('refreshToken', cookieBase());
    throw new AppError('Session expired. Please log in again', 401);
  }
  if (verdict === 'reuse') {
    // A token rotated long ago is being replayed: assume theft and revoke every session.
    await User.updateOne({ _id: user._id }, { $set: { refreshTokens: [] } });
    res.clearCookie('refreshToken', cookieBase());
    throw new AppError('Session invalid. Please log in again', 401);
  }
  if (verdict === 'rotate') {
    // Mark it rotated, but only if nobody else did first. Losing that race just means a parallel request
    // (another tab) rotated it a moment ago, which is the same harmless "grace" case, so we carry on.
    await User.updateOne(
      { _id: user._id, refreshTokens: { $elemMatch: { hash, rotatedAt: null } } },
      { $set: { 'refreshTokens.$.rotatedAt': new Date() } }
    );
  }
  // verdict === 'grace' also lands here: issue a fresh token without revoking anything.

  const accessToken = await issueSession(user, res);
  res.json({ user, accessToken });
});

exports.logout = asyncHandler(async (req, res) => {
  const token = req.cookies.refreshToken;
  if (token) {
    try {
      const { id } = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
      await User.updateOne({ _id: id }, { $pull: { refreshTokens: { hash: hashToken(token) } } });
    } catch {
      /* token already invalid: nothing to revoke */
    }
  }
  res.clearCookie('refreshToken', cookieBase());
  res.json({ message: 'Logged out' });
});

exports.me = (req, res) => res.json({ user: req.user });
