const test = require('node:test');
const assert = require('node:assert/strict');
const { GRACE_MS, isPastGrace, timeTakenSeconds, draftFromAnswers, toSelections } = require('../src/utils/attempts');
const { grade } = require('../src/utils/grade');

const T0 = Date.parse('2026-01-01T10:00:00Z');

test('isPastGrace: open until the deadline plus the grace period, closed after', () => {
  const attempt = { endsAt: new Date(T0 + 60_000) };
  assert.equal(isPastGrace(attempt, T0 + 60_000), false);
  assert.equal(isPastGrace(attempt, T0 + 60_000 + GRACE_MS), false);
  assert.equal(isPastGrace(attempt, T0 + 60_000 + GRACE_MS + 1), true);
});

test('timeTakenSeconds: never exceeds the attempt allowance, never negative', () => {
  const started = new Date(T0);
  const ends = new Date(T0 + 300_000);
  assert.equal(timeTakenSeconds(started, ends, new Date(T0 + 90_000)), 90);
  assert.equal(timeTakenSeconds(started, ends, new Date(T0 + 310_000)), 300); // submitted during grace
  assert.equal(timeTakenSeconds(started, ends, ends), 300); // expired attempts close at their deadline
  assert.equal(timeTakenSeconds(started, ends, new Date(T0 - 5_000)), 0);
});

test('draftFromAnswers: drops unanswered entries and ids outside the attempt', () => {
  const answers = [
    { questionId: 'a', selected: 1 },
    { questionId: 'b', selected: null },
    { questionId: 'c' },
    { questionId: 'x', selected: 2 },
    { questionId: 'd', selected: 0 },
    null,
  ];
  assert.deepEqual(draftFromAnswers(answers), { a: 1, x: 2, d: 0 });
  assert.deepEqual(draftFromAnswers(answers, new Set(['a', 'd'])), { a: 1, d: 0 });
  assert.deepEqual(draftFromAnswers(undefined), {});
});

test('an expired attempt is scored from the autosaved draft, not as zero', () => {
  const questions = [
    { _id: 'a', text: '', options: ['x', 'y'], correctIndex: 1, points: 1 },
    { _id: 'b', text: '', options: ['x', 'y'], correctIndex: 0, points: 1 },
  ];
  const draft = draftFromAnswers([{ questionId: 'a', selected: 1 }]);
  const g = grade({ questions }, toSelections(draft));
  assert.equal(g.score, 1);
  assert.equal(grade({ questions }, toSelections(undefined)).score, 0); // no draft at all
});
