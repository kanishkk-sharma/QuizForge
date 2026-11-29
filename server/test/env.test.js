const test = require('node:test');
const assert = require('node:assert/strict');
const { checkEnv, parseTrustProxy, seedGuard } = require('../src/config/env');

const strong = 'a'.repeat(24) + 'B'.repeat(24);
const strong2 = 'c'.repeat(24) + 'D'.repeat(24);
const base = { MONGO_URI: 'mongodb://127.0.0.1/q', JWT_ACCESS_SECRET: strong, JWT_REFRESH_SECRET: strong2 };

test('a good production config passes (TRUST_PROXY only produces a warning)', () => {
  const { errors, warnings } = checkEnv({ ...base, NODE_ENV: 'production' });
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /TRUST_PROXY/);
  assert.deepEqual(checkEnv({ ...base, NODE_ENV: 'production', TRUST_PROXY: '1' }).warnings, []);
});

test('missing required variables are always errors', () => {
  const { errors } = checkEnv({});
  assert.equal(errors.length, 3);
});

test('the placeholder secrets from .env.example are refused in production, warned about in development', () => {
  const placeholder = { ...base, JWT_ACCESS_SECRET: 'replace_with_a_long_random_string', JWT_REFRESH_SECRET: 'replace_with_a_different_long_random_string' };
  assert.equal(checkEnv({ ...placeholder, NODE_ENV: 'production', TRUST_PROXY: '1' }).errors.length, 2);
  const dev = checkEnv({ ...placeholder, NODE_ENV: 'development' });
  assert.equal(dev.errors.length, 0);
  assert.equal(dev.warnings.length, 2);
});

test('short secrets and identical secrets are refused in production', () => {
  assert.equal(checkEnv({ ...base, JWT_ACCESS_SECRET: 'short', NODE_ENV: 'production', TRUST_PROXY: '1' }).errors.length, 1);
  assert.equal(checkEnv({ ...base, JWT_REFRESH_SECRET: strong, NODE_ENV: 'production', TRUST_PROXY: '1' }).errors.length, 1);
});

test('TRUST_PROXY=true is rejected because it lets clients spoof their IP', () => {
  assert.equal(checkEnv({ ...base, TRUST_PROXY: 'true' }).errors.length, 1);
});

test('parseTrustProxy', () => {
  assert.equal(parseTrustProxy(undefined), false);
  assert.equal(parseTrustProxy(''), false);
  assert.equal(parseTrustProxy('0'), false);
  assert.equal(parseTrustProxy('true'), false);
  assert.equal(parseTrustProxy('1'), 1);
  assert.equal(parseTrustProxy('2'), 2);
  assert.equal(parseTrustProxy('loopback'), 'loopback');
});

test('seedGuard allows only local, non-production databases unless forced', () => {
  const ok = (uri, env = {}, argv = []) => seedGuard({ MONGO_URI: uri, ...env }, argv) === null;
  assert.ok(ok('mongodb://127.0.0.1:27017/quizforge'));
  assert.ok(ok('mongodb://admin:pw@localhost:27017/quizforge'));
  assert.ok(!ok('mongodb+srv://u:p@cluster0.x.mongodb.net/db'));
  assert.ok(!ok('mongodb://db.example.com/prod'));
  assert.ok(!ok('mongodb://localhost.evil.com/x'));
  assert.ok(!ok('mongodb://127.0.0.1/x', { NODE_ENV: 'production' }));
  assert.ok(ok('mongodb://db.example.com/prod', {}, ['--force']));
});

test('seedGuard never prints database credentials', () => {
  const msg = seedGuard({ MONGO_URI: 'mongodb+srv://bob:hunter2@c0.mongodb.net/db' }, []);
  assert.ok(!msg.includes('hunter2') && !msg.includes('bob'));
});
