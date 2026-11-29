// Environment validation. Pure (takes an env object) so it can be unit tested.
const PLACEHOLDER = /replace_with|change_?me|your_/i;
const weakSecret = (v) => !v || v.length < 32 || PLACEHOLDER.test(v);

// TRUST_PROXY is the number of reverse proxies in front of the app (1 for Render, Heroku, a single nginx, ...).
// Unset means "none": client IPs come straight from the socket and X-Forwarded-For is ignored, so it cannot be spoofed.
const parseTrustProxy = (v) => {
  if (v === undefined || v === '' || v === 'false' || v === '0' || v === 'true') return false;
  return /^\d+$/.test(v) ? Number(v) : v; // hop count, or an Express preset such as "loopback" / a CIDR list
};

const checkEnv = (env = process.env) => {
  const errors = [];
  const warnings = [];
  const prod = env.NODE_ENV === 'production';
  const strict = (msg) => (prod ? errors : warnings).push(msg);

  for (const key of ['MONGO_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if (!env[key]) errors.push(`Missing required environment variable: ${key}`);
  }
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if (env[key] && weakSecret(env[key])) {
      strict(`${key} is a placeholder or shorter than 32 characters. Generate one with: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`);
    }
  }
  if (env.JWT_ACCESS_SECRET && env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
    strict('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different values.');
  }
  if (env.TRUST_PROXY === 'true') {
    errors.push('TRUST_PROXY=true trusts every X-Forwarded-For hop and lets clients spoof their IP. Use the number of proxies (for example 1).');
  }
  if (prod && (env.TRUST_PROXY === undefined || env.TRUST_PROXY === '')) {
    warnings.push('TRUST_PROXY is not set. If the app runs behind a reverse proxy or load balancer, set TRUST_PROXY=1 (the number of proxies); otherwise every visitor shares the proxy\'s IP and rate limits hit everyone at once.');
  }
  return { errors, warnings };
};

// The seed wipes every user, quiz and attempt and creates accounts with publicly documented passwords.
// Returns an explanation when it should refuse to run, or null when it is safe (local database, not production, or --force).
const seedGuard = (env = process.env, argv = process.argv) => {
  const uri = env.MONGO_URI || '';
  const isLocal = /^mongodb:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/|\?|$)/.test(uri);
  if (argv.includes('--force') || (env.NODE_ENV !== 'production' && isLocal)) return null;
  return (
    'Refusing to seed: this would erase the database and create accounts with known passwords.\n' +
    `Target: ${uri.replace(/\/\/[^@/]*@/, '//***@')}  NODE_ENV=${env.NODE_ENV || 'development'}\n` +
    'If this really is a throwaway database, run: npm run seed -- --force'
  );
};

module.exports = { checkEnv, parseTrustProxy, weakSecret, seedGuard };
