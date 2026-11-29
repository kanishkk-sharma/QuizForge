// Decides what to do with a presented refresh token. Pure, so the security rules can be unit tested.
//
// Each stored entry is { hash, createdAt, rotatedAt }. Rotating a token marks it with rotatedAt instead of deleting it,
// which lets us tell three situations apart:
//   unknown  the token is not stored (logged out, evicted, or never issued): reject, but do NOT revoke other sessions
//   rotate   the normal case: a live token is exchanged for a new one
//   grace    the token was rotated moments ago: two tabs refreshing together, or a retry after a lost response.
//            Allowed without revoking anything.
//   reuse    the token was rotated a while ago and is being replayed: assume theft and revoke every session

const REUSE_GRACE_MS = 30 * 1000;
const MAX_SESSIONS = 5; // live refresh tokens per user (one per signed-in device)
const MAX_STORED = 200; // hard cap on stored entries per user, including rotated ones kept for reuse detection

const classifyRefresh = (entry, now = Date.now()) => {
  if (!entry) return 'unknown';
  if (!entry.rotatedAt) return 'rotate';
  return now - new Date(entry.rotatedAt).getTime() <= REUSE_GRACE_MS ? 'grace' : 'reuse';
};

// Hashes of the oldest live sessions to drop so that, after a new login, at most MAX_SESSIONS stay signed in.
const sessionsToEvict = (entries = [], max = MAX_SESSIONS) => {
  const live = entries
    .filter((e) => !e.rotatedAt)
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const excess = live.length - (max - 1);
  return excess > 0 ? live.slice(0, excess).map((e) => e.hash) : [];
};

module.exports = { REUSE_GRACE_MS, MAX_SESSIONS, MAX_STORED, classifyRefresh, sessionsToEvict };
