// Pure helpers shared by the attempt controller (kept free of database code so they can be unit tested).

// Submissions that arrive slightly after the deadline (network latency) are still accepted.
const GRACE_MS = 15 * 1000;
const DONE_STATUSES = ['submitted', 'expired'];

const isPastGrace = (attempt, now = Date.now()) => now > new Date(attempt.endsAt).getTime() + GRACE_MS;

// Seconds used, never more than the attempt's own allowance (endsAt - startedAt).
const timeTakenSeconds = (startedAt, endsAt, closedAt) => {
  const end = Math.min(new Date(closedAt).getTime(), new Date(endsAt).getTime());
  return Math.max(0, Math.round((end - new Date(startedAt).getTime()) / 1000));
};

// Builds the stored draft ({ questionId: optionIndex }) from the client's answer list.
// Unanswered entries are dropped; `allowed` (a Set of question ids) discards ids that are not part of the attempt.
const draftFromAnswers = (answers = [], allowed = null) => {
  const out = {};
  for (const a of answers) {
    if (!a || a.selected === null || a.selected === undefined) continue;
    const id = String(a.questionId);
    if (allowed && !allowed.has(id)) continue;
    out[id] = a.selected;
  }
  return out;
};

const toSelections = (obj) => new Map(Object.entries(obj || {}));

module.exports = { GRACE_MS, DONE_STATUSES, isPastGrace, timeTakenSeconds, draftFromAnswers, toSelections };
