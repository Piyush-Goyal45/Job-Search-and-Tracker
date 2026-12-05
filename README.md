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
