const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  text: { type: String, required: [true, 'Question text is required'], trim: true, maxlength: 500 },
  options: {
    type: [String],
    validate: [
      (v) => v.length >= 2 && v.length <= 6 && v.every((o) => o && o.trim()),
      'Each question needs 2-6 non-empty options',
    ],
  },
  correctIndex: { type: Number, required: [true, 'Correct answer is required'], min: 0 },
  explanation: { type: String, default: '', trim: true, maxlength: 500 },
  points: { type: Number, default: 1, min: 1, max: 100 },
});

questionSchema.pre('validate', function () {
  if (this.correctIndex >= this.options.length) {
    this.invalidate('correctIndex', 'Correct answer must match one of the options');
  }
});

const quizSchema = new mongoose.Schema(
  {
    title: { type: String, required: [true, 'Title is required'], trim: true, minlength: 3, maxlength: 120 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    category: { type: String, default: 'General', trim: true, maxlength: 40 },
    timeLimit: { type: Number, required: [true, 'Time limit is required'], min: 1, max: 180 }, // minutes
    maxAttempts: { type: Number, default: 0, min: 0, max: 100 }, // completed attempts allowed per learner, 0 = unlimited
    questions: { type: [questionSchema], default: [] },
    isPublished: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

quizSchema.pre('validate', function () {
  if (this.isPublished && this.questions.length === 0) {
    this.invalidate('isPublished', 'Add at least one question before publishing');
  }
});

quizSchema.index({ isPublished: 1, createdAt: -1 });

module.exports = mongoose.model('Quiz', quizSchema);
