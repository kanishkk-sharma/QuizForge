# QuizForge

A full-stack quiz platform built with the MERN stack. Admins create and publish timed multiple-choice quizzes and watch analytics. Learners browse published quizzes, take them against a countdown, and review detailed results.

## Features

- **Roles:** `admin` and `user`, enforced on the server (`restrictTo`) and in the React router.
- **Auth:** JWT access token (15 min, kept in memory) plus refresh token (7 days, httpOnly cookie, rotated on every use, stored hashed; replaying an old token revokes all sessions, but a token rotated in the last 30 s is tolerated so two tabs refreshing together do not sign you out). The Axios client refreshes silently on 401 and on page load.
- **Quiz management (admin):** create, edit, delete, publish/unpublish, multiple-choice questions with 2-6 options, correct answer, points, explanation, per-quiz time limit.
- **Taking quizzes (user):** countdown driven by the server's deadline (corrected for clock skew), auto-submit at zero with retry, question navigator, resume of a running attempt. Answers are **autosaved to the server** as you go (and kept in the browser), so a closed tab, crash, dropped connection or switch of device does not lose them.
- **Attempt limits (admin):** optional per-quiz limit on completed attempts per learner (0 = unlimited). Learners always see the answer key after an attempt, so use a limit for graded quizzes.
- **Server-side grading:** correct answers are never sent to the browser before submission. A submit more than 15 s after the deadline is scored from the last autosaved answers, not the answers in the request. Questions and answer key are copied when the attempt starts, so editing the quiz mid-attempt changes nothing for learners already taking it.
- **Results:** score, correct/incorrect/unanswered, time taken, per-question review with explanations. Answers are stored as a snapshot, so editing a quiz later never changes past results.
- **Analytics (admin):** totals (learners, quizzes, attempts), average score and time, attempts and average score per day, score distribution, most attempted quizzes, recent attempts. Charts use Recharts.
- **Validation:** express-validator and Mongoose schemas on the server, matching checks on the client. Central error handler, loading and empty states, toast notifications.
- **Hardening:** helmet, CORS allow-list, bcrypt (12 rounds), body size limit, role never accepted from registration input. Rate limits: 10 failed log-ins per 15 min per IP, 20 sign-ups per hour per IP, 300 other auth calls per 15 min. The server refuses to start in production with placeholder, short or identical JWT secrets. An expiry sweep (every minute) closes attempts whose time ran out without a submit.

## Project structure

```
quizforge/
├── server/                 Express + Mongoose API
│   ├── test/               node:test suites (npm test)
│   └── src/
│       ├── config/         db, env (startup checks, seed guard)
│       ├── models/         User, Quiz, Attempt
│       ├── controllers/    auth, quiz, attempt, analytics
│       ├── routes/         auth, quizzes, attempts, admin
│       ├── middleware/     auth (protect, restrictTo), validate, error, rateLimit
│       ├── utils/          tokens, refreshPolicy, attempts, grading, helpers
│       ├── seed.js         sample data
│       ├── migrate-refresh-tokens.js   one-time upgrade script
│       └── server.js
└── client/                 React (Vite) app
    └── src/
        ├── api/client.js   Axios instance with refresh logic
        ├── context/        Auth + Toast providers
        ├── components/     Layout, ProtectedRoute, UI helpers
        └── pages/          AuthPage, QuizList, QuizTake, Result, MyAttempts, admin/*
```

## Setup

**Requirements:** Node.js 18+ and MongoDB (local, or a free MongoDB Atlas cluster).

### 1. Backend

```bash
cd server
npm install
cp .env.example .env        # then edit the values
npm run seed                # optional: loads sample users, quizzes and attempts (local database only)
npm run dev                 # http://localhost:5000
```

Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to long random strings:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 2. Frontend

```bash
cd client
npm install
npm run dev                 # http://localhost:5173
```

Vite proxies `/api` to `localhost:5000`, so no client environment file is needed in development.

### Seed accounts

| Role  | Email                | Password   |
|-------|----------------------|------------|
| Admin | admin@quizforge.com  | Admin@123  |
| User  | user@quizforge.com   | User@1234  |

The seed also creates six more learners (`aarav@quizforge.com`, `priya@...`, etc., all `User@1234`), three published quizzes, one draft and 45 sample attempts over the last 14 days. Running the seed again wipes the database first, so it refuses to run in production or against a non-local database unless you pass `--force` (`npm run seed -- --force`). Never seed a real database: these accounts have public passwords.

To make an existing account an admin, set its `role` to `admin` directly in MongoDB. Registration always creates `user` accounts.

## API reference

All routes are under `/api`. Protected routes expect `Authorization: Bearer <accessToken>`.

| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register` | public | Create account, returns user and access token |
| POST | `/auth/login` | public | Log in |
| POST | `/auth/refresh` | cookie | Rotate refresh token, returns new access token |
| POST | `/auth/logout` | cookie | Revoke the current refresh token |
| GET | `/auth/me` | user | Current user |
| GET | `/quizzes` | user/admin | List (users see published only) |
| GET | `/quizzes/:id` | user/admin | Metadata for users, full quiz for admins |
| POST / PUT / DELETE | `/quizzes`, `/quizzes/:id` | admin | Create, update, delete |
| PATCH | `/quizzes/:id/publish` | admin | Toggle published state |
| POST | `/attempts/start` | user | Start or resume an attempt, returns questions without answers |
| PUT | `/attempts/:id/draft` | user | Autosave current answers (replaces the stored draft) |
| POST | `/attempts/:id/submit` | user | Submit answers, graded server-side; safe to repeat |
| GET | `/attempts/mine` | user | Own attempt history |
| GET | `/attempts/:id` | owner/admin | Detailed result |
| GET | `/admin/analytics` | admin | Dashboard data |

## Production

```bash
cd client && npm run build
cd ../server && NODE_ENV=production npm start
```

With `NODE_ENV=production` Express serves `client/dist` as well as the API, so everything runs on one origin. This keeps the refresh cookie simple (`SameSite=Lax`, `Secure`). If you host the client and API on different domains, set `VITE_API_URL`, `CLIENT_URL`, and `COOKIE_SAMESITE=none` (HTTPS required). 

**Reverse proxy:** set `TRUST_PROXY` to the number of proxies in front of the app (`1` on Render, Heroku, Railway or a single nginx). Leave it unset if clients connect directly. If it is wrong, rate limiting either treats every visitor as one client (set too low) or can be bypassed with a forged `X-Forwarded-For` header (set too high). `TRUST_PROXY=true` is rejected.

Before going live: use strong secrets (the server checks this), a managed MongoDB with auth enabled, and HTTPS.

### Netlify frontend

The root `netlify.toml` builds and publishes `client/dist` and routes direct visits to React Router pages such as `/login` and `/register` through `index.html`. The static deploy does not run the Express API. For this split deployment, the frontend needs `VITE_API_URL` set to the deployed API's HTTPS URL, including `/api`, and the API needs the cross-origin settings described above.

### Upgrading an existing database

Refresh tokens changed shape (hash, created, rotated). Run `npm run migrate:tokens` in `server/` once; it clears stored refresh tokens, so every user signs in again. New attempts store `snapshot`, `draft` and `draftAt`, and quizzes gain `maxAttempts`; old documents keep working without a migration (running attempts from before the upgrade are graded against the live quiz, as before). New indexes are created automatically on start-up.

## Design notes and limits

- One correct answer per question (single choice). Multi-select would need a change to `correctIndex` and the grading util.
- Deleting a quiz also deletes its attempts, so analytics stay consistent.
- A user has at most one running attempt per quiz (enforced by a partial unique index).
- Answers autosave about 0.6 s after each change, one request at a time. The draft is replaced wholesale on each save, so it stays small.
- A learner whose time runs out without submitting is graded from the last autosave when the sweep next runs (within about 75 s), or immediately if they return first. Expired attempts count at their deadline, so "time taken" for abandoned attempts equals the full limit.
- If two tabs refresh the same token within 30 s, both succeed and the extra token is left unused until it expires; this is harmless but briefly counts toward the 5-device limit.
- There is no per-account lockout, password reset, or email verification.

## Tests

```bash
cd server && npm test
```

Uses Node's built-in test runner (no extra dependencies). It covers grading, timing and draft rules, refresh-token policy, environment and seed guards, and the attempt controller flow (snapshots, autosave, late submit, racing submits, attempt limits, expiry sweep) against an in-memory stand-in for the models. There are no integration tests against a real MongoDB and no client tests yet.
