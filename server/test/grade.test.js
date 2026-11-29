const test = require('node:test');
const assert = require('node:assert/strict');
const { grade } = require('../src/utils/grade');

const quiz = {
  questions: [
    { _id: 'a', text: 'q1', options: ['x', 'y', 'z'], correctIndex: 1, points: 2 },
    { _id: 'b', text: 'q2', options: ['x', 'y'], correctIndex: 0, points: 1 },
    { _id: 'c', text: 'q3', options: ['x', 'y'], correctIndex: 1, points: 1 },
  ],
};
const run = (entries) => grade(quiz, new Map(entries));

test('all correct scores full marks', () => {
  const g = run([['a', 1], ['b', 0], ['c', 1]]);
  assert.deepEqual([g.score, g.totalPoints, g.percentage, g.correctCount], [4, 4, 100, 3]);
});

test('nothing answered scores zero but still reports every question', () => {
  const g = run([]);
  assert.equal(g.score, 0);
  assert.equal(g.totalQuestions, 3);
  assert.ok(g.answers.every((a) => a.selected === null && a.isCorrect === false));
});

test('invalid selections never score: out of range, negative, string, null', () => {
  assert.equal(run([['a', 9]]).score, 0);
  assert.equal(run([['a', -1]]).score, 0);
  assert.equal(run([['a', '1']]).score, 0);
  assert.equal(run([['a', null]]).score, 0);
});

test('unknown question ids are ignored', () => {
  assert.equal(run([['zzz', 1], ['a', 1]]).score, 2);
});

test('points are weighted and percentage is rounded to one decimal', () => {
  const g = run([['a', 1]]); // 2 of 4 points
  assert.equal(g.percentage, 50);
  const odd = grade({ questions: [1, 2, 3].map((n) => ({ _id: String(n), text: '', options: ['a', 'b'], correctIndex: 0, points: 1 })) }, new Map([['1', 0]]));
  assert.equal(odd.percentage, 33.3);
});

test('an empty quiz does not divide by zero', () => {
  assert.equal(grade({ questions: [] }, new Map()).percentage, 0);
});

test('the result is a snapshot: it copies the options array rather than aliasing it', () => {
  const g = run([]);
  g.answers[0].options.push('mutated');
  assert.equal(quiz.questions[0].options.length, 3);
});
