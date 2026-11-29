const Quiz = require('../models/Quiz');
const Attempt = require('../models/Attempt');
const { AppError, asyncHandler } = require('../utils/helpers');
const { grade } = require('../utils/grade');
const { GRACE_MS, DONE_STATUSES, isPastGrace, timeTakenSeconds, draftFromAnswers, toSelections } = require('../utils/attempts');

const WORKING_FIELDS = '+snapshot +draft +draftAt';

// The questions this attempt is graded against: the copy taken when it began. Attempts that started before snapshots
// existed fall back to the live quiz.
const questionsFor = async (attempt) => {
  if (attempt.snapshot?.length) return attempt.snapshot;
  const quiz = await Quiz.findById(attempt.quiz).select('questions').lean();
  return quiz?.questions || null;
};

// Closes an attempt exactly once. The update only matches while the attempt is still "in-progress", so when a manual
// submit, an auto-submit and the expiry sweep race, one wins and the others get the stored result back (null here).
// `expired` closes it as of its deadline from the last autosaved draft; otherwise it uses the given selections.
const closeAttempt = async (attempt, selections, expired) => {
  const questions = await questionsFor(attempt);
  if (!questions) return null;
  const g = grade({ questions }, selections);
  const now = new Date();
  const closedAt = expired ? new Date(attempt.endsAt) : now;
  return Attempt.findOneAndUpdate(
    { _id: attempt._id, status: 'in-progress' },
    {
      $set: {
        status: expired ? 'expired' : 'submitted',
        submittedAt: closedAt,
        timeTaken: timeTakenSeconds(attempt.startedAt, attempt.endsAt, closedAt),
        autoSubmitted: expired || now.getTime() >= new Date(attempt.endsAt).getTime() - 3000,
        score: g.score,
        totalPoints: g.totalPoints,
        percentage: g.percentage,
        correctCount: g.correctCount,
        totalQuestions: g.totalQuestions,
        answers: g.answers,
      },
      $unset: { snapshot: 1, draft: 1, draftAt: 1 },
    },
    { new: true }
  ).lean();
};

exports.start = asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.body.quizId);
  if (!quiz || !quiz.isPublished) throw new AppError('This quiz is not available', 404);
  if (!quiz.questions.length) throw new AppError('This quiz has no questions yet', 400);

  const open = { user: req.user._id, quiz: quiz._id, status: 'in-progress' };
  let attempt = await Attempt.findOne(open).select(WORKING_FIELDS);

  // An abandoned attempt past its deadline is closed first, scored from whatever the learner had autosaved.
  if (attempt && isPastGrace(attempt)) {
    await closeAttempt(attempt, toSelections(attempt.draft), true);
    attempt = null;
  }

  let resumed = Boolean(attempt);
  if (!attempt) {
    if (quiz.maxAttempts > 0) {
      const used = await Attempt.countDocuments({ user: req.user._id, quiz: quiz._id, status: { $in: DONE_STATUSES } });
      if (used >= quiz.maxAttempts) {
        throw new AppError(`You have used all ${quiz.maxAttempts} ${quiz.maxAttempts === 1 ? 'attempt' : 'attempts'} for this quiz`, 403);
      }
    }
    const startedAt = new Date();
    try {
      attempt = await Attempt.create({
        user: req.user._id,
        quiz: quiz._id,
        quizTitle: quiz.title,
        startedAt,
        endsAt: new Date(startedAt.getTime() + quiz.timeLimit * 60 * 1000),
        snapshot: quiz.questions.map((q) => ({
          _id: q._id, text: q.text, options: q.options, correctIndex: q.correctIndex, explanation: q.explanation, points: q.points,
        })),
      });
    } catch (e) {
      if (e.code !== 11000) throw e;
      // A double click or a second tab started it a moment ago: join that attempt instead of failing.
      attempt = await Attempt.findOne(open).select(WORKING_FIELDS);
      if (!attempt) throw e;
      resumed = true;
    }
  }

  const questions = attempt.snapshot?.length ? attempt.snapshot : quiz.questions;
  res.status(resumed ? 200 : 201).json({
    attemptId: attempt._id,
    startedAt: attempt.startedAt,
    endsAt: attempt.endsAt,
    serverTime: Date.now(),
    draft: attempt.draft || {},
    draftAt: attempt.draftAt || null,
    quiz: {
      _id: quiz._id,
      title: attempt.quizTitle,
      timeLimit: Math.round((new Date(attempt.endsAt) - new Date(attempt.startedAt)) / 60000),
      questions: questions.map((q) => ({ _id: q._id, text: q.text, options: [...q.options], points: q.points })),
    },
  });
});

// Autosave: the client sends its current answers every time they change. The stored draft is replaced wholesale, so it
// stays bounded, and it is what the attempt is graded from if the learner never manages to submit.
exports.saveDraft = asyncHandler(async (req, res) => {
  const attempt = await Attempt.findOne({ _id: req.params.id, user: req.user._id, status: 'in-progress' }).select('endsAt +snapshot');
  if (!attempt) throw new AppError('This attempt is no longer open', 409);
  if (isPastGrace(attempt)) throw new AppError('Time is up for this attempt', 409);

  const allowed = attempt.snapshot?.length ? new Set(attempt.snapshot.map((q) => String(q._id))) : null;
  const savedAt = new Date();
  await Attempt.updateOne(
    { _id: attempt._id, status: 'in-progress' },
    { $set: { draft: draftFromAnswers(req.body.answers, allowed), draftAt: savedAt } }
  );
  res.json({ savedAt });
});

exports.submit = asyncHandler(async (req, res) => {
  const attempt = await Attempt.findOne({ _id: req.params.id, user: req.user._id }).select(WORKING_FIELDS);
  if (!attempt) throw new AppError('Attempt not found', 404);
  if (attempt.status !== 'in-progress') {
    const { snapshot, draft, draftAt, ...rest } = attempt.toObject(); // idempotent: already graded
    return res.json(rest);
  }

  // Within the deadline (plus grace) the submitted answers count. Later than that, the last autosaved draft does.
  const late = isPastGrace(attempt);
  const selections = late ? toSelections(attempt.draft) : new Map((req.body.answers || []).map((a) => [String(a.questionId), a.selected]));

  let closed = await closeAttempt(attempt, selections, late);
  if (!closed) closed = await Attempt.findById(attempt._id).lean(); // another request closed it first
  if (!closed || closed.status === 'in-progress') throw new AppError('This quiz no longer exists', 404);
  res.json(closed);
});

// Closes attempts whose deadline (plus grace) has passed without a submission, so they are scored from the autosaved
// draft and show up in results and analytics even if the learner never comes back. Safe to run on several instances.
exports.sweepExpired = async (limit = 100) => {
  const stale = await Attempt.find({ status: 'in-progress', endsAt: { $lt: new Date(Date.now() - GRACE_MS) } })
    .select(WORKING_FIELDS)
    .limit(limit);
  let closed = 0;
  for (const attempt of stale) {
    try {
      if (await closeAttempt(attempt, toSelections(attempt.draft), true)) closed++;
    } catch (e) {
      console.error(`Expiry sweep failed for attempt ${attempt._id}:`, e.message);
    }
  }
  return closed;
};

exports.mine = asyncHandler(async (req, res) => {
  const attempts = await Attempt.find({ user: req.user._id, status: { $in: DONE_STATUSES } })
    .sort('-submittedAt')
    .select('-answers')
    .lean();
  res.json(attempts);
});

exports.getOne = asyncHandler(async (req, res) => {
  const attempt = await Attempt.findById(req.params.id).populate('user', 'name email').lean();
  if (!attempt) throw new AppError('Attempt not found', 404);
  const ownerId = String(attempt.user._id);
  if (ownerId !== String(req.user._id) && req.user.role !== 'admin') throw new AppError('Attempt not found', 404);
  if (attempt.status === 'in-progress') throw new AppError('This attempt is still in progress', 400);
  res.json(attempt);
});
