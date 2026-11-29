// Exercises controllers/attemptController.js against a tiny in-memory stand-in for the Mongoose models.
// This verifies the control flow (snapshot grading, autosave, late submit, racing closes, attempt limits, sweep).
// It does not verify MongoDB's own query semantics, which need an integration test against a real database.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// ---- in-memory fakes -------------------------------------------------------------------------------------------
let seq = 0;
const newId = () => `id${++seq}`;
const clone = (o) => (o ? structuredClone(o) : o);

const matches = (doc, filter) =>
  Object.entries(filter).every(([k, v]) => {
    const x = doc[k];
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('$in' in v) return v.$in.map(String).includes(String(x));
      if ('$lt' in v) return new Date(x) < new Date(v.$lt);
    }
    return String(x) === String(v);
  });

const chain = (fn) => ({ select() { return this; }, lean() { return this; }, limit(n) { this.n = n; return this; }, then: (a, b) => Promise.resolve(fn(this.n)).then(a, b) });
const withToObject = (d) => (d ? Object.defineProperty(clone(d), 'toObject', { value() { return clone(d); }, enumerable: false }) : d);

const store = { attempts: [], quizzes: [], writes: 0 };
const FakeAttempt = {
  findOne: (f) => chain(() => withToObject(store.attempts.find((d) => matches(d, f)))),
  findById: (id) => chain(() => clone(store.attempts.find((d) => d._id === id))),
  find: (f) => chain((n) => store.attempts.filter((d) => matches(d, f)).slice(0, n || undefined).map(withToObject)),
  countDocuments: async (f) => store.attempts.filter((d) => matches(d, f)).length,
  create: async (data) => {
    if (FakeAttempt.onCreate) await FakeAttempt.onCreate(data);
    const doc = { _id: newId(), status: 'in-progress', draft: {}, ...clone(data) };
    store.attempts.push(doc);
    return withToObject(doc);
  },
  updateOne: async (f, u) => {
    const d = store.attempts.find((x) => matches(x, f));
    if (d) { Object.assign(d, u.$set); store.writes++; }
    return { modifiedCount: d ? 1 : 0 };
  },
  findOneAndUpdate: (f, u) => chain(() => {
    const d = store.attempts.find((x) => matches(x, f));
    if (!d) return null;
    Object.assign(d, u.$set);
    for (const k of Object.keys(u.$unset || {})) delete d[k];
    store.writes++;
    return clone(d);
  }),
};
const FakeQuiz = { findById: (id) => chain(() => withToObject(store.quizzes.find((q) => q._id === id))) };

const stub = (rel, exports) => {
  const file = require.resolve(path.join('..', 'src', rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
};
stub('models/Attempt.js', FakeAttempt);
stub('models/Quiz.js', FakeQuiz);
const c = require('../src/controllers/attemptController');
const { GRACE_MS } = require('../src/utils/attempts');

// ---- helpers ---------------------------------------------------------------------------------------------------
const call = async (handler, req) => {
  const res = { code: 200, status(x) { this.code = x; return this; }, json(b) { this.body = b; return this; } };
  let err = null;
  await handler(req, res, (e) => { err = e; });
  return { res, err };
};
const learner = { _id: 'u1', role: 'user' };
const mkQuiz = (over = {}) => ({
  _id: 'q1', title: 'Demo', isPublished: true, timeLimit: 5, maxAttempts: 0,
  questions: [
    { _id: 'a', text: 'A?', options: ['x', 'y'], correctIndex: 1, points: 2, explanation: '' },
    { _id: 'b', text: 'B?', options: ['x', 'y'], correctIndex: 0, points: 1, explanation: '' },
  ],
  ...over,
});
const reset = (quiz = mkQuiz()) => { store.attempts = []; store.quizzes = [quiz]; store.writes = 0; FakeAttempt.onCreate = null; };
const start = (user = learner) => call(c.start, { user, body: { quizId: 'q1' } });
const submit = (id, answers, user = learner) => call(c.submit, { user, params: { id }, body: { answers } });
const draft = (id, answers, user = learner) => call(c.saveDraft, { user, params: { id }, body: { answers } });
const age = (id, ms) => { const d = store.attempts.find((x) => x._id === id); d.endsAt = new Date(Date.now() - ms); d.startedAt = new Date(Date.now() - ms - 300_000); };

// ---- tests -----------------------------------------------------------------------------------------------------
test('start never leaks correct answers and creates a snapshot', async () => {
  reset();
  const { res } = await start();
  assert.equal(res.code, 201);
  assert.equal(res.body.quiz.questions.length, 2);
  assert.ok(res.body.quiz.questions.every((q) => !('correctIndex' in q) && !('explanation' in q)));
  assert.equal(store.attempts[0].snapshot.length, 2);
});

test('starting again resumes the same attempt (200) with its saved draft', async () => {
  reset();
  const first = await start();
  await draft(first.res.body.attemptId, [{ questionId: 'a', selected: 1 }]);
  const again = await start();
  assert.equal(again.res.code, 200);
  assert.equal(again.res.body.attemptId, first.res.body.attemptId);
  assert.deepEqual(again.res.body.draft, { a: 1 });
  assert.equal(store.attempts.length, 1);
});

test('editing the quiz mid-attempt changes neither the questions shown nor the grading', async () => {
  reset();
  const { res } = await start();
  store.quizzes[0].questions[0].correctIndex = 0; // admin flips the answer key after the learner began
  store.quizzes[0].questions.pop(); // ...and removes a question
  const resumed = await start();
  assert.equal(resumed.res.body.quiz.questions.length, 2);
  const done = await submit(res.body.attemptId, [{ questionId: 'a', selected: 1 }, { questionId: 'b', selected: 0 }]);
  assert.equal(done.res.body.score, 3); // graded against the original key
  assert.equal(done.res.body.totalPoints, 3);
});

test('autosave keeps only answered questions that belong to the attempt, and replaces the previous draft', async () => {
  reset();
  const { res } = await start();
  const id = res.body.attemptId;
  const saved = await draft(id, [{ questionId: 'a', selected: 1 }, { questionId: 'b', selected: null }, { questionId: 'nope', selected: 0 }]);
  assert.ok(saved.res.body.savedAt);
  assert.deepEqual(store.attempts[0].draft, { a: 1 });
  await draft(id, [{ questionId: 'b', selected: 0 }]);
  assert.deepEqual(store.attempts[0].draft, { b: 0 });
});

test('autosave is refused once the attempt is past its deadline plus grace, or already closed', async () => {
  reset();
  const { res } = await start();
  const id = res.body.attemptId;
  age(id, GRACE_MS + 1000);
  assert.equal((await draft(id, [{ questionId: 'a', selected: 1 }])).err.statusCode, 409);
  await submit(id, []);
  assert.equal((await draft(id, [{ questionId: 'a', selected: 1 }])).err.statusCode, 409);
});

test('a submit inside the grace period still counts the submitted answers', async () => {
  reset();
  const { res } = await start();
  const id = res.body.attemptId;
  age(id, 5_000); // 5 s after the deadline
  const done = await submit(id, [{ questionId: 'a', selected: 1 }]);
  assert.equal(done.res.body.status, 'submitted');
  assert.equal(done.res.body.score, 2);
});

test('a submit after the grace period is scored from the autosaved draft instead of zero', async () => {
  reset();
  const { res } = await start();
  const id = res.body.attemptId;
  await draft(id, [{ questionId: 'a', selected: 1 }]);
  age(id, GRACE_MS + 1000);
  const done = await submit(id, [{ questionId: 'b', selected: 0 }]); // late answers are ignored
  assert.equal(done.res.body.status, 'expired');
  assert.equal(done.res.body.autoSubmitted, true);
  assert.equal(done.res.body.score, 2); // only the draft counts
  assert.equal(new Date(done.res.body.submittedAt).getTime(), new Date(store.attempts[0].endsAt).getTime());
  assert.ok(!('snapshot' in done.res.body) && !('draft' in done.res.body));
});

test('concurrent and repeated submits close the attempt exactly once and return the same result', async () => {
  reset();
  const { res } = await start();
  const id = res.body.attemptId;
  const answers = [{ questionId: 'a', selected: 1 }];
  const [x, y] = await Promise.all([submit(id, answers), submit(id, answers)]);
  const z = await submit(id, [{ questionId: 'a', selected: 0 }]); // a later, different submit must not re-grade
  assert.equal(store.writes, 1);
  for (const r of [x, y, z]) { assert.equal(r.err, null); assert.equal(r.res.body.score, 2); assert.equal(r.res.body.status, 'submitted'); }
});

test('returning to an abandoned attempt closes it from the draft, then starts a fresh one', async () => {
  reset();
  const first = await start();
  const oldId = first.res.body.attemptId;
  await draft(oldId, [{ questionId: 'a', selected: 1 }, { questionId: 'b', selected: 0 }]);
  age(oldId, 10 * 60_000);
  const next = await start();
  assert.equal(next.res.code, 201);
  assert.notEqual(next.res.body.attemptId, oldId);
  const old = store.attempts.find((a) => a._id === oldId);
  assert.equal(old.status, 'expired');
  assert.equal(old.score, 3);
});

test('two near-simultaneous starts join one attempt instead of failing with a duplicate-key error', async () => {
  reset();
  FakeAttempt.onCreate = async (data) => { // another request wins the race and inserts first
    FakeAttempt.onCreate = null;
    store.attempts.push({ _id: 'winner', status: 'in-progress', draft: {}, snapshot: data.snapshot, ...clone(data) });
    throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
  };
  const { res, err } = await start();
  assert.equal(err, null);
  assert.equal(res.code, 200);
  assert.equal(res.body.attemptId, 'winner');
});

test('attempt limit: blocks a new attempt once used up, but never blocks resuming an open one', async () => {
  reset(mkQuiz({ maxAttempts: 1 }));
  const first = await start();
  assert.equal(first.res.code, 201);
  assert.equal((await start()).res.body.attemptId, first.res.body.attemptId); // resume is fine
  await submit(first.res.body.attemptId, []);
  const blocked = await start();
  assert.equal(blocked.err.statusCode, 403);
  assert.match(blocked.err.message, /1 attempt\b/);
  assert.equal(store.attempts.length, 1);
});

test('attempt limit of 0 means unlimited', async () => {
  reset(mkQuiz({ maxAttempts: 0 }));
  for (let i = 0; i < 3; i++) { const { res } = await start(); await submit(res.body.attemptId, []); }
  assert.equal(store.attempts.length, 3);
});

test('another learner cannot submit or autosave someone else\'s attempt', async () => {
  reset();
  const { res } = await start();
  const other = { _id: 'u2', role: 'user' };
  assert.equal((await submit(res.body.attemptId, [], other)).err.statusCode, 404);
  assert.equal((await draft(res.body.attemptId, [], other)).err.statusCode, 409);
  assert.equal(store.attempts[0].status, 'in-progress');
});

test('the expiry sweep closes overdue attempts from their drafts and leaves live ones alone', async () => {
  reset();
  const a = await start(); // will be overdue
  await draft(a.res.body.attemptId, [{ questionId: 'a', selected: 1 }]);
  age(a.res.body.attemptId, GRACE_MS + 5000);
  const b = await start({ _id: 'u2', role: 'user' }); // still running
  const n = await c.sweepExpired();
  assert.equal(n, 1);
  const closed = store.attempts.find((x) => x._id === a.res.body.attemptId);
  assert.equal(closed.status, 'expired');
  assert.equal(closed.score, 2);
  assert.equal(store.attempts.find((x) => x._id === b.res.body.attemptId).status, 'in-progress');
  assert.equal(await c.sweepExpired(), 0); // idempotent
});
