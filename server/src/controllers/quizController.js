const Quiz = require('../models/Quiz');
const Attempt = require('../models/Attempt');
const { AppError, asyncHandler, escapeRegex } = require('../utils/helpers');
const { DONE_STATUSES } = require('../utils/attempts');

const FIELDS = ['title', 'description', 'category', 'timeLimit', 'maxAttempts', 'questions', 'isPublished'];
const pick = (b) => Object.fromEntries(FIELDS.filter((f) => b[f] !== undefined).map((f) => [f, b[f]]));
const sum = (qs) => qs.reduce((s, q) => s + (q.points || 1), 0);

exports.list = asyncHandler(async (req, res) => {
  const { q, category } = req.query;
  const isAdmin = req.user.role === 'admin';
  const filter = {};
  if (!isAdmin) filter.isPublished = true;
  if (category) filter.category = String(category);
  if (q) filter.title = { $regex: escapeRegex(q), $options: 'i' };

  const quizzes = await Quiz.find(filter)
    .sort('-createdAt')
    .select('title description category timeLimit maxAttempts isPublished createdAt updatedAt questions.points')
    .lean();

  // Attempt statistics are limited to the quizzes on this page (and use the {quiz, status} / {user, status} indexes)
  // instead of scanning every attempt ever made. Only admins see the all-learners count.
  const ids = quizzes.map((z) => z._id);
  const [counts, mine, open] = await Promise.all([
    isAdmin
      ? Attempt.aggregate([{ $match: { quiz: { $in: ids }, status: { $in: DONE_STATUSES } } }, { $group: { _id: '$quiz', n: { $sum: 1 } } }])
      : [],
    isAdmin
      ? []
      : Attempt.aggregate([
          { $match: { user: req.user._id, quiz: { $in: ids }, status: { $in: DONE_STATUSES } } },
          { $group: { _id: '$quiz', best: { $max: '$percentage' }, tries: { $sum: 1 } } },
        ]),
    isAdmin ? [] : Attempt.find({ user: req.user._id, quiz: { $in: ids }, status: 'in-progress' }).select('quiz').lean(),
  ]);

  const countMap = new Map(counts.map((c) => [String(c._id), c.n]));
  const mineMap = new Map(mine.map((m) => [String(m._id), m]));
  const openSet = new Set(open.map((a) => String(a.quiz)));

  res.json(
    quizzes.map(({ questions, ...rest }) => {
      const id = String(rest._id);
      return {
        ...rest,
        questionCount: questions.length,
        totalPoints: sum(questions),
        ...(isAdmin
          ? { attemptCount: countMap.get(id) || 0 }
          : { myBest: mineMap.get(id)?.best ?? null, myTries: mineMap.get(id)?.tries ?? 0, myOpen: openSet.has(id) }),
      };
    })
  );
});

exports.categories = asyncHandler(async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { isPublished: true };
  res.json(await Quiz.distinct('category', filter));
});

exports.getOne = asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id).lean();
  if (!quiz) throw new AppError('Quiz not found', 404);
  if (req.user.role === 'admin') return res.json(quiz);
  if (!quiz.isPublished) throw new AppError('Quiz not found', 404);
  // Learners never receive questions or answers here; those come from starting an attempt.
  const { questions, createdBy, ...meta } = quiz;
  const [myTries, myOpen] = await Promise.all([
    Attempt.countDocuments({ user: req.user._id, quiz: quiz._id, status: { $in: DONE_STATUSES } }),
    Attempt.exists({ user: req.user._id, quiz: quiz._id, status: 'in-progress' }),
  ]);
  res.json({ ...meta, questionCount: questions.length, totalPoints: sum(questions), myTries, myOpen: Boolean(myOpen) });
});

exports.create = asyncHandler(async (req, res) => {
  const quiz = await Quiz.create({ ...pick(req.body), createdBy: req.user._id });
  res.status(201).json(quiz);
});

exports.update = asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id);
  if (!quiz) throw new AppError('Quiz not found', 404);
  quiz.set(pick(req.body));
  await quiz.save();
  res.json(quiz);
});

exports.togglePublish = asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id);
  if (!quiz) throw new AppError('Quiz not found', 404);
  quiz.isPublished = !quiz.isPublished;
  await quiz.save();
  res.json({ _id: quiz._id, isPublished: quiz.isPublished });
});

exports.remove = asyncHandler(async (req, res) => {
  const quiz = await Quiz.findById(req.params.id);
  if (!quiz) throw new AppError('Quiz not found', 404);
  await Attempt.deleteMany({ quiz: quiz._id });
  await quiz.deleteOne();
  res.json({ message: 'Quiz deleted' });
});
