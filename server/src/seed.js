require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const Quiz = require('./models/Quiz');
const Attempt = require('./models/Attempt');
const { grade } = require('./utils/grade');

const q = (text, options, correctIndex, explanation = '', points = 1) => ({ text, options, correctIndex, explanation, points });

const quizzes = [
  {
    title: 'JavaScript Fundamentals', category: 'Programming', timeLimit: 5, isPublished: true,
    description: 'Core language concepts every web developer should know cold.',
    questions: [
      q('Which keyword declares a block-scoped variable?', ['var', 'let', 'function', 'define'], 1, '`let` and `const` are block-scoped; `var` is function-scoped.'),
      q('What does typeof null return?', ['"null"', '"object"', '"undefined"', '"number"'], 1, 'A long-standing quirk of the language.'),
      q('Which array method adds an item to the end?', ['push', 'pop', 'shift', 'unshift'], 0, 'push appends; unshift prepends.'),
      q('What does === compare?', ['Value only', 'Value and type', 'Reference only', 'Type only'], 1, 'Strict equality does no type coercion.', 2),
      q('Which of these is NOT a primitive type?', ['string', 'number', 'object', 'boolean'], 2, 'Objects are reference types.'),
    ],
  },
  {
    title: 'General Science Sprint', category: 'Science', timeLimit: 4, isPublished: true,
    description: 'Five quick questions across physics, chemistry and biology.',
    questions: [
      q('What is the chemical symbol for gold?', ['Ag', 'Au', 'Gd', 'Go'], 1, 'From the Latin "aurum".'),
      q('Which planet is closest to the Sun?', ['Venus', 'Earth', 'Mercury', 'Mars'], 2),
      q('Which organelle is known as the powerhouse of the cell?', ['Nucleus', 'Ribosome', 'Mitochondrion', 'Golgi body'], 2, 'Mitochondria produce most of the cell\'s ATP.'),
      q('Approximately how fast does light travel in a vacuum?', ['3 x 10^5 m/s', '3 x 10^8 m/s', '3 x 10^6 m/s', '3 x 10^10 m/s'], 1, 'About 299,792,458 m/s.', 2),
      q('What gas do plants absorb for photosynthesis?', ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Hydrogen'], 2),
    ],
  },
  {
    title: 'World Geography Challenge', category: 'Geography', timeLimit: 6, isPublished: true,
    description: 'Capitals, mountains and oceans from around the globe.',
    questions: [
      q('What is the capital of Australia?', ['Sydney', 'Melbourne', 'Canberra', 'Perth'], 2),
      q('Which is the largest ocean on Earth?', ['Atlantic', 'Indian', 'Arctic', 'Pacific'], 3),
      q('Which continent has the most countries?', ['Asia', 'Africa', 'Europe', 'South America'], 1, 'Africa has 54 recognised countries.'),
      q('Mount Everest lies in which mountain range?', ['Andes', 'Alps', 'Himalayas', 'Rockies'], 2),
      q('What is the capital of Canada?', ['Toronto', 'Ottawa', 'Vancouver', 'Montreal'], 1),
    ],
  },
  {
    title: 'Python Basics (draft)', category: 'Programming', timeLimit: 3, isPublished: false,
    description: 'Work in progress. Not visible to learners until published.',
    questions: [
      q('Which symbol starts a comment in Python?', ['//', '#', '--', '/*'], 1),
      q('What is the output type of 3 / 2 in Python 3?', ['int', 'float', 'str', 'bool'], 1),
    ],
  },
];

const learners = ['Aarav Sharma', 'Priya Nair', 'Rohan Mehta', 'Sneha Iyer', 'Kabir Singh', 'Ananya Das'];

const { seedGuard } = require('./config/env');
const refusal = seedGuard();
if (refusal) {
  console.error(refusal);
  process.exit(1);
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([User.deleteMany({}), Quiz.deleteMany({}), Attempt.deleteMany({})]);

  const admin = await User.create({ name: 'Quiz Admin', email: 'admin@quizforge.com', password: 'Admin@123', role: 'admin' });
  const users = [await User.create({ name: 'Demo User', email: 'user@quizforge.com', password: 'User@1234' })];
  for (const name of learners) {
    users.push(await User.create({ name, email: `${name.split(' ')[0].toLowerCase()}@quizforge.com`, password: 'User@1234' }));
  }
  const created = await Quiz.insertMany(quizzes.map((z) => ({ ...z, createdBy: admin._id })));
  const published = created.filter((z) => z.isPublished).map((z) => z.toObject());

  // Sample attempts spread across the last 14 days so the analytics charts have something to show.
  const attempts = [];
  const rand = (n) => Math.floor(Math.random() * n);
  for (let i = 0; i < 45; i++) {
    const quiz = published[rand(published.length)];
    const user = users[rand(users.length)];
    const skill = 0.35 + Math.random() * 0.6;
    const selections = new Map(
      quiz.questions.map((qq) => {
        const right = Math.random() < skill;
        const wrong = (qq.correctIndex + 1 + rand(qq.options.length - 1)) % qq.options.length;
        return [String(qq._id), right ? qq.correctIndex : wrong];
      })
    );
    const g = grade(quiz, selections);
    const submittedAt = new Date(Date.now() - rand(14) * 86400000 - rand(80000000));
    const timeTaken = 40 + rand(quiz.timeLimit * 60 - 40);
    attempts.push({
      user: user._id, quiz: quiz._id, quizTitle: quiz.title, status: 'submitted',
      startedAt: new Date(submittedAt - timeTaken * 1000), endsAt: new Date(submittedAt - timeTaken * 1000 + quiz.timeLimit * 60000),
      submittedAt, timeTaken, ...g, autoSubmitted: false,
    });
  }
  await Attempt.insertMany(attempts);

  console.log('Seed complete.\n  Admin: admin@quizforge.com / Admin@123\n  User:  user@quizforge.com  / User@1234');
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
