const mongoose = require('mongoose');

// Answers are stored as a snapshot so results stay accurate even if the quiz is edited later.
const answerSchema = new mongoose.Schema(
  {
    questionId: mongoose.Schema.Types.ObjectId,
    text: String,
    options: [String],
    selected: { type: Number, default: null },
    correctIndex: Number,
    isCorrect: Boolean,
    explanation: String,
    points: Number,
  },
  { _id: false }
);

// The questions exactly as they were when the attempt began. Grading uses this copy, so an admin editing the quiz
// mid-attempt cannot change what the learner sees or how the attempt is scored. Never sent to clients (select: false)
// and removed once the attempt is closed, because `answers` then holds the permanent record.
const snapshotQuestionSchema = new mongoose.Schema({
  text: String,
  options: [String],
  correctIndex: Number,
  explanation: String,
  points: Number,
});

const attemptSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', required: true },
    quizTitle: { type: String, required: true },
    status: { type: String, enum: ['in-progress', 'submitted', 'expired'], default: 'in-progress' },
    startedAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    submittedAt: Date,
    timeTaken: { type: Number, default: 0 }, // seconds
    score: { type: Number, default: 0 },
    totalPoints: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    correctCount: { type: Number, default: 0 },
    totalQuestions: { type: Number, default: 0 },
    autoSubmitted: { type: Boolean, default: false },
    answers: { type: [answerSchema], default: [] },
    // Working state of a running attempt, removed when it closes.
    snapshot: { type: [snapshotQuestionSchema], default: [], select: false },
    draft: { type: mongoose.Schema.Types.Mixed, default: {}, select: false }, // { questionId: optionIndex }, autosaved by the client
    draftAt: { type: Date, select: false },
  },
  { timestamps: true }
);

// A user can only have one running attempt per quiz.
attemptSchema.index({ user: 1, quiz: 1 }, { unique: true, partialFilterExpression: { status: 'in-progress' } });
attemptSchema.index({ quiz: 1, status: 1 }); // per-quiz attempt counts
attemptSchema.index({ user: 1, status: 1, submittedAt: -1 }); // "my results" and per-learner stats
attemptSchema.index({ status: 1, submittedAt: -1 }); // analytics: recent and per-day
attemptSchema.index({ status: 1, endsAt: 1 }); // expiry sweep

module.exports = mongoose.model('Attempt', attemptSchema);
