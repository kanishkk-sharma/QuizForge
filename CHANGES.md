# Changes in this version

## Reliability
- **Answers autosave to the server** (`PUT /attempts/:id/draft`), merged with the browser copy by timestamp on resume. Closing the tab, crashing or switching device no longer loses answers.
- **Auto-submit retries** with back-off, on reconnect, and every 10 s while the deadline has passed. Submit is idempotent.
- **Late or abandoned attempts are graded from the last autosave** instead of scoring zero. A sweep closes them every minute, so they appear in results and analytics even if the learner never returns.
- **Atomic close:** manual submit, auto-submit, a second tab and the sweep can race; exactly one closes the attempt and the rest get the stored result.
- **Questions and answer key are snapshotted at start**, so editing a quiz mid-attempt cannot change what a learner sees or how they are scored.
- A near-simultaneous double start joins the existing attempt instead of returning a duplicate-key error. Resume returns 200 rather than 201.
- Expired attempts now record the deadline as `submittedAt`, which fixes the per-day and average-time analytics.

## Security
- Production refuses to start with placeholder, short or identical JWT secrets (warns in development).
- `seed` refuses production and non-local databases unless `--force` is given, and never prints credentials.
- Refresh rotation tolerates a token rotated within 30 s (two tabs, retries) and only revokes all sessions on genuine replay. Unknown tokens are rejected without revoking others. All token writes are atomic.
- Rate limits split by purpose (10 failed logins / 15 min, 20 sign-ups / hour, 300 other auth calls). Login no longer reveals unknown emails through timing.
- `TRUST_PROXY` is configurable (default: none), replacing the hard-coded `1` that allowed `X-Forwarded-For` spoofing when no proxy was present.

## Performance
- The quiz list only counts attempts for the quizzes it returns, and attempt indexes now match the queries used.

## Features and polish
- Optional per-quiz attempt limit (`maxAttempts`), shown in the list, intro screen and editor.
- Editor: removing the correct option now requires choosing a new one instead of silently selecting option 1.
- Analytics show current quiz titles.

## Tests and packaging
- 40 tests (`npm test`, no new dependencies).
- `.env` and `node_modules` are not included; run `npm install` in both folders and copy `server/.env.example` to `server/.env`.

## Upgrading
Run `npm run migrate:tokens` once in `server/` (signs everyone out). See README.
