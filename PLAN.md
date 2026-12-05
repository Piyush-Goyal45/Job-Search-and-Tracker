# Company Records: Job Application Tracker

A private dashboard that records every job application and keeps it current: where you applied, what stage it's at, the tailored resume, referral contacts with ready-to-send messages, and recruiter emails from Gmail.

## 1. Architecture

| Layer | Choice |
|---|---|
| App | Next.js 15 (App Router) + TypeScript + Tailwind CSS v4, lucide icons |
| Hosting | Vercel (production deploy from this repo) |
| Database | Supabase Postgres via the transaction pooler (`postgres` driver, `prepare: false`) |
| Files | Resume PDFs stored as `bytea` in Postgres; no separate file storage |
| Auth | One username and password from env (`APP_USERNAME`, `APP_PASSWORD`). Signed HMAC session cookie (`SESSION_SECRET`), 30 days. Middleware protects every page and API route except `/login`. |
| Background work | Runs on dot's computer, not Vercel: Gmail sync (IMAP, read-only), daily Slack summary, resume tailoring, referral search, scraping (only on request). Writes straight to Postgres. |

## 2. Data model (`db/schema.sql`)

- `companies`: id, name, normalized name (unique), website, LinkedIn URL, notes
- `jobs`: one row per job and its application. Fields: platform, url (unique), apply_url, title, location, work mode, experience asked, match %, why it fits, gaps, job description text, posted date, applicants, Easy Apply, still open, **stage**, priority, resume plan, applied_at, follow_up_at, notes, archived, created_by (`you` or `dot`)
- `resumes`: job_id, label, filename, pdf (bytea), base and tailored keyword scores, reviewer decision, report, is_current
- `referrals`: job_id, name, title, LinkedIn URL, why this person, message, status (`to_contact`, `sent`, `replied`, `referred`, `no_reply`), sent_at
- `emails`: gmail message id (unique), job_id, from, subject, snippet, received_at, kind (`applied_ack`, `assessment`, `interview`, `rejection`, `offer`, `other`), needs_review
- `events`: append-only timeline (job_id, actor, type, detail JSON, created_at)

Nothing is hard-deleted. "Archive" only hides a row, and every change writes an event.

Stages: `saved → tailoring → ready → applied → screening → interview → offer | rejected | ghosted`

## 3. Screens

1. **Login**: username and password.
2. **Home (Today)**:
   - Stat strip: Ready to apply, Applied, In process (screening + interview), Follow-ups due, New emails.
   - "Needs attention" list: overdue follow-ups, unreviewed emails, and referrals not yet contacted.
   - **Main table**: company and role, platform, match %, experience, location, posted date, stage (inline dropdown), follow-up (inline date), and action buttons: **Apply ↗**, **Resume ⬇**, **Referral 👤** (popover with the person and the message, plus **Copy**).
   - Search, filters (stage, platform, city), sort, and an "Archived" toggle.
3. **Side drawer** (click a row): every field is editable, plus the job description, resume list with download, referrals (copy message, mark sent or replied), emails, notes, and timeline.
4. **Board**: kanban by stage, with drag and drop to change stage.
5. **Add job**: modal with URL (required), company, title, platform (auto-detected from the URL), location, and job description text. Duplicates are rejected by URL.
6. **Export**: `/api/export` downloads a ZIP of CSVs for every table plus all PDFs.

## 4. Test plan

Automated end-to-end tests use Playwright against a production build (`next build && next start`). They run in a separate Postgres schema, `test`, which is reset and seeded before each run, so real data is never touched.

| # | Flow | Expected |
|---|---|---|
| T1 | Open `/` without logging in | Redirected to `/login` |
| T2 | Wrong password | Error shown; still on login |
| T3 | Correct login | Home loads with stats and the seeded jobs |
| T4 | Search "Bain" | Only the Bain row remains |
| T5 | Filter stage = Ready to apply | Only ready rows; count matches the stat |
| T6 | Change a stage inline | Persists after reload; event logged |
| T7 | Set a follow-up date inline | Persists; appears in the "Follow-ups due" count when due |
| T8 | Referral popover → Copy | Message is copied to the clipboard |
| T9 | Resume ⬇ | Returns `application/pdf` with a non-empty body |
| T10 | Open drawer, edit notes, save | Persists; timeline shows the edit |
| T11 | Drawer: mark referral as sent | Status changes; sent_at is set |
| T12 | Add job (new URL) | Row appears at the top with stage Saved |
| T13 | Add job (duplicate URL) | Error "already tracked" |
| T14 | Archive job | Hidden from the default view; visible with the Archived toggle; restore works |
| T15 | Board: drag a card to Applied | Stage updates; applied_at is set |
| T16 | Export | ZIP downloads containing jobs.csv and the resumes folder |
| T17 | API without session | 401 |
| T18 | Logout | Session cleared; redirected to login |
| T19 | Mobile viewport (390px) | Home usable: cards instead of the table, no horizontal overflow |

Worker tests (Python): Gmail classifier unit tests (sample subjects and bodies → kind), company matching, and an idempotent re-run (a second sync inserts 0 rows).

Release gate: all of T1–T19 and the worker tests pass, `npm run build` and `npm run lint` are clean, then deploy to production and run a smoke test (T1, T3, T9) against the live URL.

## 5. Operations

- Env vars (Vercel): `DATABASE_URL`, `APP_USERNAME`, `APP_PASSWORD`, `SESSION_SECRET`.
- Worker (dot): Gmail sync at 09:00, 14:00 and 19:00 IST; Slack summary at 09:30 IST; resume tailoring, referral search and scraping run on request.
