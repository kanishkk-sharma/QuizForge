const test = require('node:test');
const assert = require('node:assert/strict');
const { REUSE_GRACE_MS, MAX_SESSIONS, classifyRefresh, sessionsToEvict } = require('../src/utils/refreshPolicy');

const NOW = Date.parse('2026-01-01T10:00:00Z');
const live = (hash, ageMin = 0) => ({ hash, createdAt: new Date(NOW - ageMin * 60_000), rotatedAt: null });
const rotated = (hash, agoMs) => ({ hash, createdAt: new Date(NOW - 3_600_000), rotatedAt: new Date(NOW - agoMs) });

test('a token that is not stored is rejected without revoking other sessions', () => {
  assert.equal(classifyRefresh(undefined, NOW), 'unknown');
});

test('a live token is rotated normally', () => {
  assert.equal(classifyRefresh(live('h'), NOW), 'rotate');
});

test('a token rotated moments ago is a harmless race (two tabs, lost response)', () => {
  assert.equal(classifyRefresh(rotated('h', 2_000), NOW), 'grace');
  assert.equal(classifyRefresh(rotated('h', REUSE_GRACE_MS), NOW), 'grace');
});

test('a token rotated a while ago and replayed is treated as theft', () => {
  assert.equal(classifyRefresh(rotated('h', REUSE_GRACE_MS + 1), NOW), 'reuse');
  assert.equal(classifyRefresh(rotated('h', 6 * 86_400_000), NOW), 'reuse');
});

test('sessionsToEvict: nothing to drop while under the limit', () => {
  const entries = Array.from({ length: MAX_SESSIONS - 1 }, (_, i) => live(`s${i}`, i));
  assert.deepEqual(sessionsToEvict(entries), []);
});

test('sessionsToEvict: a new login at the limit drops the oldest live session only', () => {
  const entries = [live('newest', 1), live('oldest', 500), live('mid', 100), live('a', 10), live('b', 20)];
  assert.deepEqual(sessionsToEvict(entries), ['oldest']);
});

test('sessionsToEvict: rotated entries never count as sessions and are never evicted here', () => {
  const entries = [live('a', 1), live('b', 2), rotated('r1', 100), rotated('r2', 200), rotated('r3', 300), rotated('r4', 400)];
  assert.deepEqual(sessionsToEvict(entries), []);
});
