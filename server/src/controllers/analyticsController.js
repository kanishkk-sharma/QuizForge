const User = require('../models/User');
const Quiz = require('../models/Quiz');
const Attempt = require('../models/Attempt');
const { asyncHandler } = require('../utils/helpers');
const { DONE_STATUSES } = require('../utils/attempts');

const round1 = (n) => Math.round((n || 0) * 10) / 10;
const BUCKETS = ['0-19%', '20-39%', '40-59%', '60-79%', '80-100%'];

exports.overview = asyncHandler(async (req, res) => {
  const done = { status: { $in: DONE_STATUSES } };
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 13);
  since.setUTCHours(0, 0, 0, 0);

  const [totalUsers, totalQuizzes, publishedQuizzes, totalAttempts, summary, mostAttempted, dist, daily, recent] =
    await Promise.all([
      User.countDocuments({ role: 'user' }),
      Quiz.countDocuments(),
      Quiz.countDocuments({ isPublished: true }),
      Attempt.countDocuments(done),
      Attempt.aggregate([
        { $match: done },
        { $group: { _id: null, avgScore: { $avg: '$percentage' }, avgTime: { $avg: '$timeTaken' } } },
      ]),
      Attempt.aggregate([
        { $match: done },
        { $group: { _id: '$quiz', attempts: { $sum: 1 }, avgScore: { $avg: '$percentage' } } },
        { $sort: { attempts: -1 } },
        { $limit: 5 },
      ]),
      Attempt.aggregate([
        { $match: done },
        { $bucket: { groupBy: '$percentage', boundaries: [0, 20, 40, 60, 80, 101], default: 'other', output: { count: { $sum: 1 } } } },
      ]),
      Attempt.aggregate([
        { $match: { ...done, submittedAt: { $gte: since } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$submittedAt' } }, attempts: { $sum: 1 }, avgScore: { $avg: '$percentage' } } },
      ]),
      Attempt.find(done)
        .sort('-submittedAt')
        .limit(8)
        .populate('user', 'name')
        .select('user quizTitle percentage score totalPoints timeTaken submittedAt')
        .lean(),
    ]);

  // Show each quiz's current title (a rename must not leave stale names on the chart).
  const titleRows = await Quiz.find({ _id: { $in: mostAttempted.map((m) => m._id) } }).select('title').lean();
  const titles = new Map(titleRows.map((q) => [String(q._id), q.title]));

  const distMap = new Map(dist.map((d) => [d._id, d.count]));
  const scoreDistribution = BUCKETS.map((range, i) => ({ range, count: distMap.get(i * 20) || 0 }));

  const dailyMap = new Map(daily.map((d) => [d._id, d]));
  const attemptsByDay = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(since);
    d.setUTCDate(d.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    const row = dailyMap.get(key);
    return { date: key.slice(5), attempts: row?.attempts || 0, avgScore: round1(row?.avgScore) };
  });

  res.json({
    totals: {
      users: totalUsers,
      quizzes: totalQuizzes,
      publishedQuizzes,
      attempts: totalAttempts,
      avgScore: round1(summary[0]?.avgScore),
      avgTime: Math.round(summary[0]?.avgTime || 0),
    },
    mostAttempted: mostAttempted.map((m) => ({ quizId: m._id, title: titles.get(String(m._id)) || 'Deleted quiz', attempts: m.attempts, avgScore: round1(m.avgScore) })),
    scoreDistribution,
    attemptsByDay,
    recent,
  });
});
