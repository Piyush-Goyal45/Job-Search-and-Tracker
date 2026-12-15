# Job Search and Tracker: working notes for Claude

A one-person job-hunt system: a dashboard to track applications, a Chrome extension that reads job pages and fills
application forms, and small laptop scripts that answer form questions with AI and fetch new jobs.
The full plain-language map, with diagrams, is [docs/SYSTEM.md](docs/SYSTEM.md). Read it before changing how parts talk to each other.

## Start of every conversation

1. If `HANDOFF.md` exists in this folder, read it first. It is private (git-ignored): the current state, what is waiting
   on the owner, decisions already made, and the next steps. Newest entries win.
2. Run `git status` and `git log --oneline -10` to see the branch and recent work.
3. Before ending a conversation that changed something, the owner types `/handoff`, which updates `HANDOFF.md`.

## The parts and where they live

| Part | Where | What it does |
|---|---|---|
| Dashboard + its backend | `src/app` (pages), `src/app/api` (backend routes), `src/lib` | Next.js on Vercel. Board, inbox, settings, and the API the extension calls |
| Database | Supabase Postgres. Schema `db/schema.sql`, changes in `db/migrations/` | The shared notebook: jobs, companies, events, settings, resumes, the AI question queue |
| Chrome extension | `extension/` (`background.js` service worker, `content.js` panel, `core.js` page reading + filling) | Recognises the job on the page, fills forms, Save this job, Mark applied |
| Helper | `worker/dot_answers.mjs`, started by `worker/windows/start-helper-session.ps1 -Hours N` | Answers the extension's written questions with headless Claude Code (Haiku) from the queue table |
| Job fetching | `worker/jobfetch/fetch.mjs` → `filter.mjs` → `import.mjs` | Bright Data Web Scraper API: capped fetch, clean and dedupe, import as stage Saved (dry run unless `--save`) |
| Backup | `worker/windows/backup-db.ps1` (weekly scheduled task) | Copies the database to a local folder. Backups never go to GitHub |
| Gmail | `worker/gmail_sync.py`, `worker/email_triage*.mjs` | Reads replies to jobs already applied for. Runs only from the dashboard's Check Gmail button |

## Commands

```
npm run dev                                                  # dashboard on localhost:3000 (needs .env.local)
npx tsc --noEmit -p .        npm run lint                    # type check and lint: both must be clean before a merge
npx playwright test -c extension/test/playwright.config.ts   # extension suite (made-up pages, no network)
npx playwright test                                          # dashboard end-to-end tests, isolated `test` schema only
node --test worker/tests/*.test.mjs                          # worker tests
```

After a change to `extension/`, bump `"version"` in `extension/manifest.json`; the panel header shows it, which is how
the owner tells old code from new after reloading the extension.

## Hard rules

- **Plan first.** Tell the owner each step and wait for a go-ahead. Do exactly what was agreed; ask in plain text if anything comes up.
- **One branch per change**, made from `main`. Merge into `main` and push only when the owner says so. Pushing `main` deploys to Vercel.
- **Never merge the `upstream` remote** (the friend's original repo) unless the owner asks for that specific merge.
- **Never press Submit, Apply or Send** on any application, and never build anything that does. The owner submits.
- **Never log into job sites as the owner** (LinkedIn, Naukri…), and never automate a logged-in job-site account.
- **Secrets:** never print, commit or paste them. `.env*` files are git-ignored. `.env.vercel` is the only file that goes into
  Vercel; never put `.env.local` there (it holds the database owner login). This repo is public: no personal data in committed files.
- **Database:** use `DATABASE_URL` (limited login) for data; `OWNER_DATABASE_URL` only for migrations. Read before you write,
  and show the owner what a write will change.
- **Bright Data:** cap every run (`limit_per_input`, total credits stated up front). It never stops at zero by itself.
- **Helper:** runs only during the owner's applying window, when asked. Its scheduled task stays disabled.
- **Tests:** never loosen a test to make it pass. Docs ship with the change: update `docs/SYSTEM.md` in the same branch.
