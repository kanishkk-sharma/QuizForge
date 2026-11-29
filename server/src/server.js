require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const { checkEnv, parseTrustProxy } = require('./config/env');

const { errors, warnings } = checkEnv();
warnings.forEach((w) => console.warn(`[config] ${w}`));
if (errors.length) {
  errors.forEach((e) => console.error(`[config] ${e}`));
  process.exit(1);
}

const connectDB = require('./config/db');
const errorHandler = require('./middleware/error');
const { sessionLimiter } = require('./middleware/rateLimit');
const { sweepExpired } = require('./controllers/attemptController');

const app = express();
const isProd = process.env.NODE_ENV === 'production';

// Number of reverse proxies in front of the app (see TRUST_PROXY in .env.example). Defaults to none, so client IPs
// cannot be spoofed through X-Forwarded-For.
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));
app.use(helmet());
const origins = (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: origins, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
if (!isProd) app.use(morgan('dev'));

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', sessionLimiter, require('./routes/auth')); // login and register add stricter limits of their own
app.use('/api/quizzes', require('./routes/quizzes'));
app.use('/api/attempts', require('./routes/attempts'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', (_req, res) => res.status(404).json({ message: 'Route not found' }));

// In production the API also serves the built React app (same origin keeps the refresh cookie simple).
if (isProd) {
  const dist = path.join(__dirname, '../../client/dist');
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use(errorHandler);

const SWEEP_EVERY_MS = 60 * 1000;
const startSweeper = () => {
  const run = () => sweepExpired().catch((e) => console.error('Expiry sweep failed:', e.message));
  run();
  setInterval(run, SWEEP_EVERY_MS).unref();
};

const port = process.env.PORT || 5000;
connectDB()
  .then(() => {
    app.listen(port, () => console.log(`QuizForge API running on port ${port}`));
    startSweeper();
  })
  .catch((err) => {
    console.error('Database connection failed:', err.message);
    process.exit(1);
  });
