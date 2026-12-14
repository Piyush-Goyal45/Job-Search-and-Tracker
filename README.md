# Company Records

A private job-application tracker: every job, its stage, the tailored resume PDF, referral contacts with a ready-to-send message, recruiter emails from Gmail, and a full timeline, all on one screen.

Built with **Next.js 15 · TypeScript · Tailwind CSS v4 · Supabase Postgres**, deployed on **Vercel**. See [PLAN.md](PLAN.md) for the architecture and test plan.

## Features
- **Home (Today):** stats, a "needs attention" strip (due follow-ups, referrals to ask, unmatched emails), and a searchable, filterable table. Each row has **Apply ↗**, **Resume ⬇** and **Referral 👤** (person + message + Copy), plus inline stage and follow-up date.
- **Side panel:** edit everything; resumes (view, download, upload); referrals (copy, status); emails; job description; timeline.
- **Board:** kanban with drag and drop between stages.
- **Add job:** paste a link from any platform (LinkedIn, Naukri, Indeed, Wellfound, career sites…); the platform is auto-detected and duplicates are blocked.
- **Export:** one ZIP with CSVs of every table and all resume PDFs.
- Nothing is hard-deleted (archive + restore), and every change is written to the timeline.

## Environment variables
| Name | Purpose |
|---|---|
| `DATABASE_URL` | Supabase **transaction pooler** URI (port 6543) |
| `APP_USERNAME` / `APP_PASSWORD` | Dashboard login |
| `SESSION_SECRET` | Random string used to sign the session cookie |
| `DB_SCHEMA` | Optional; defaults to `public` (tests use `test`) |

## Development
```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev
```

## Database
`db/schema.sql` is idempotent. `worker/seed.py <schema>` applies it and seeds data.

## Laptop answer helper (Windows)

The extension's written questions are answered by Claude Code on your laptop, through the `dot_answer_queue` table: the dashboard writes an encrypted question, the helper picks it up within a second, runs `claude -p` with Haiku (no tools, no settings, an empty temp folder) and writes the answer back. Questions answered before are reused from the `answers` table without asking Claude.

1. Create `worker/.env.dot` (git-ignored) with `DOT_QUEUE_SCHEMA=public`, `DOT_QUEUE_DATABASE_URL` (the `dot_queue_worker` login, which can only touch the queue table) and `DOT_QUEUE_SECRET` (the same value as in Vercel).
2. `node worker/dot_answers.mjs --smoke` checks that Claude Code answers on this machine.
3. **Applying window (the normal way):** `powershell -ExecutionPolicy Bypass -File worker/windows/start-helper-session.ps1 -Hours 4` starts the helper hidden and it **stops by itself** when the time is up (it finishes a question in progress first). `stop-helper-session.ps1` stops it early; `helper-status.ps1` says whether it is running and until when. Log: `%LOCALAPPDATA%\JobTrackerHelper\helper.log`.
4. Optional, not used now: `install-helper.ps1` adds a scheduled task that starts the helper at every log-on (`uninstall-helper.ps1` removes it). On this laptop the task is installed but switched off.

If answers stop arriving, check the log; if Claude Code's sign-in expired, run `claude` once in a terminal and sign in again.

## Weekly backup (Windows)

Supabase's free plan keeps no backups, so the laptop keeps its own.
- `worker/windows/backup-db.ps1` copies the whole `public` schema (all tables, including resume PDFs) into one file in `D:\JobTrackerBackups\job-tracker-<date>.dump`, using `pg_dump` and `OWNER_DATABASE_URL` from `.env.local` (through Supabase's session pooler, port 5432). It keeps the newest 8 copies. Log: `D:\JobTrackerBackups\backup.log`.
- `install-backup.ps1` adds the "Job Tracker Backup" scheduled task: every Sunday at 8 PM, or at the next start if the laptop was off. `uninstall-backup.ps1` removes it and keeps the files.
- Run it by hand any time: `powershell -ExecutionPolicy Bypass -File worker/windows/backup-db.ps1`.
- **Check a copy:** `pg_restore --list <file>` lists what is inside.
- **Restore** (replaces tables with the copy; use the owner login): `pg_restore --dbname="<OWNER_DATABASE_URL with :5432>" --clean --if-exists --no-owner --no-privileges <file>`. To look without touching live data, restore into a local PostgreSQL database instead.
- The copies hold your personal data: keep them off public folders and never put them in the repo.

## Tests
```bash
npm run build
npx playwright test          # 19 end-to-end tests against an isolated `test` schema (reseeded each run)
python worker/tests/test_gmail_rules.py
```

## Worker (runs outside Vercel)
- `worker/gmail_sync.py`: read-only Gmail IMAP sync. Matches recruiter emails to companies, classifies them (application received, assessment, interview, rejection, offer) and moves the stage forward. Idempotent.
- `worker/daily_summary.py`: Slack-ready digest of follow-ups due, new emails, and applications with no reply.

## Dashboard workflow update

- Home’s **New emails** card opens matched and unmatched job mail. **Check Gmail** is an explicit, authenticated, read-only action. It uses Gmail’s stable message ID for deduplication, does not mark Gmail messages as read, and never sends email. Linking an unmatched email changes only its association, not the job stage.
- Set `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD`, and `SLACK_THREAD_URL` as server-only environment variables. After the new version is live and Gmail is verified, turn off the old Gmail polling schedule. The separate Slack follow-up summary does not read Gmail.
- Before rolling out, apply `db/migrations/002-workflow.sql` in the deployed schema. This preserves all existing records. Run `worker/backfill_listing_salary.py` to preview, then `--apply` to fill missing salaries from the existing scrape.
- On the next **user-requested** scrape, collect explicitly posted salary with currency, pay period and source URL where available. Store it in `jobs.salary_text` and `jobs.salary_source_url`; leave both empty if unverified. For shortlisted jobs, look for a verified current employee, attach their LinkedIn profile and write a short personalized draft in `referrals`. Leave unverified matches empty. Do not send drafts or schedule scraping.

## Test database isolation

Use a dedicated database for tests when available. Reset requires an explicit test-prefixed schema, qualifies every table name, and does not cascade. Worker and web database connections use only the selected schema and PostgreSQL’s system catalog, with no fallback to production. Never run a reset against the production schema.

### Written answers on the dot computer

Settings → AI for written answers → **dot computer · Antigravity** uses the Antigravity CLI already signed in on dot. Gemini remains the initial setting and the automatic fallback for Antigravity. Claude, OpenAI and OpenCode continue to use their API-key options. No CLI subscription credentials are copied to Vercel or the extension.

On dot, apply `db/migrations/005_dot_answer_queue.sql` to the dashboard schema. The worker (`worker/dot_answers.mjs`) answers with **Claude Code** (default), **Codex** or **Antigravity**, using the CLIs' own sign-ins on the dot computer, the same way dot answers in Slack. Each CLI runs with no tools, MCP servers, settings or memory files, in an empty temp folder, without app credentials in its environment. Codex uses its own sign-in folder (`~/.dot-answers/codex`, set up with `CODEX_HOME=~/.dot-answers/codex codex login --device-auth`), so another Codex login on the machine is never used. If the chosen engine fails, the worker tries Claude, then Antigravity, within the time left; Codex runs only when chosen. If no worker picks a request up within 4 s, the dashboard falls back to Gemini (`GEMINI_FALLBACKS` in `src/lib/settings.ts`) and says which AI answered.

Run the worker with `DOT_QUEUE_SCHEMA` set explicitly, `DOT_QUEUE_DATABASE_URL` pointing to a role with only queue-table access, a dedicated `DOT_QUEUE_SECRET` matching the app, and `NODE_EXTRA_CA_CERTS` set to the Supabase root CA. On dot this is handled by a supervisor script that restarts it within 5 s if it exits. `node worker/dot_answers.mjs --smoke[=claude|codex|antigravity]` checks one engine without the database. Never commit the environment file.

There is no inbound endpoint on dot. The dashboard encrypts each batch in the database, and deletes it after reading it or falling back. Expired batches are not processed. The worker never receives application-page cookies or the extension token and does not pass database credentials to the CLI. The shortest explicit character limit wins, otherwise the default is 500. Answers outside the limit, unsupported claims and invalid dropdown choices are left for review.

### Email triage (what needs attention)

Apply `db/migrations/006_email_triage.sql`. **Check Gmail** saves each job email in full (sender, recipients, text, HTML, attachment names) and sorts it into *Needs action*, *Updates*, *Receipts* or *Not job-related*. Rules settle the clear cases (receipts, platform nudges); anything else stays in *Needs action* until dot's AI reads it. On dot, run `TRIAGE_SCHEMA=public DATABASE_URL=… GEMINI_API_KEY=… node worker/email_triage.mjs` as one background process: it reads pending emails with Antigravity (Gemini as backup), writes a one-line summary, deadline and link, and moves the job stage forward for interviews, assessments, offers and rejections. It never writes to Gmail. Emails moved by hand are never re-sorted. Tests: `node --test worker/tests/email_triage.test.mjs`.

For a live integration test with fixture data, build the app, then run `DOT_LIVE_TEST=1 E2E_DB_SCHEMA=test_dot_answers npx playwright test e2e/dot-queue.spec.ts` with the test environment and Gemini key configured. This makes one Claude (on dot) and one Gemini request.
