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
