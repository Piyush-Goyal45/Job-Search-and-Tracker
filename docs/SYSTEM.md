# How your job tracker works

A plain-language map of the whole system: what each part is, where it lives, what it does, and why it is built that way. Every diagram is a real flowchart. To see the pictures, open this file **on GitHub** (it draws them automatically), or in VS Code press `Ctrl+Shift+V` after installing the free extension **"Markdown Preview Mermaid Support"**.

**Contents**
1. [The big picture](#1-the-big-picture)
2. [The parts, one by one](#2-the-parts-one-by-one)
3. [Who is allowed in: passwords, tokens and keys](#3-who-is-allowed-in-passwords-tokens-and-keys)
4. [Flow: opening the dashboard](#4-flow-opening-the-dashboard)
5. [Flow: saving a job from Naukri](#5-flow-saving-a-job-from-naukri)
6. [Flow: filling an application form](#6-flow-filling-an-application-form)
7. [Flow: one AI question, step by step](#7-flow-one-ai-question-step-by-step)
8. [Flow: "Apply on company website"](#8-flow-apply-on-company-website)
9. [Flow: Mark applied](#9-flow-mark-applied)
10. [How Claude runs on your laptop](#10-how-claude-runs-on-your-laptop)
11. [The database: what is stored where](#11-the-database-what-is-stored-where)
12. [Encryption: what "data in transit" means](#12-encryption-what-data-in-transit-means)
13. [Getting code live: GitHub, branches and deploy](#13-getting-code-live-github-branches-and-deploy)
14. [Why Playwright, and not your normal Chrome](#14-why-playwright-and-not-your-normal-chrome)
15. [Where you can make it more efficient](#15-where-you-can-make-it-more-efficient)
16. [Words used in this guide](#16-words-used-in-this-guide)

---

## 1. The big picture

Think of it as a small company with five workers. Each lives in a different place and has one job. **The database is the shared notebook**: nobody talks to anybody else directly except through it or through the dashboard.

```mermaid
flowchart LR
  subgraph LAPTOP["💻 Your laptop"]
    CHROME["Chrome + the extension<br/><i>reads job pages, fills forms</i>"]
    HELPER["The helper<br/><i>small background program</i>"]
    CLAUDE["Claude Code<br/><i>writes answers (Haiku)</i>"]
  end
  subgraph VERCEL["☁️ Vercel, Mumbai"]
    DASH["Dashboard + its backend<br/><i>the website you log into</i>"]
  end
  subgraph SUPABASE["🗄️ Supabase, Mumbai"]
    DB[("Database<br/><i>the shared notebook</i>")]
  end
  GMAIL["📧 Gmail<br/><i>read-only, optional</i>"]
  ME["🤖 Claude in VS Code (me)<br/><i>only when you ask</i>"]

  CHROME -- "save job, fetch answers,<br/>mark applied" --> DASH
  DASH -- "reads and writes rows" --> DB
  HELPER -- "checks the question queue<br/>every second" --> DB
  HELPER -- "runs, then reads the answer" --> CLAUDE
  DASH -. "Check Gmail button" .-> GMAIL
  ME -. "fetch jobs, fix data" .-> DB
```

| Worker | Lives | Its one job |
|---|---|---|
| **Extension** | Inside your Chrome | Reads the job page and fills the application form |
| **Dashboard** | Vercel's computers in Mumbai | The website: shows your jobs, and is the only door into the database for the extension |
| **Database** | Supabase's computers in Mumbai | Remembers everything: jobs, answers, resumes, settings |
| **Helper + Claude Code** | Your laptop, in the background | Answers written questions ("Why this company?") using your Claude account |
| **Me (Claude in VS Code)** | Your laptop, only while you chat with me | Bigger jobs on request: fetch new jobs, clean data, change code |

**Why split it like this?** The website must be reachable from anywhere (so it lives in the cloud); your Claude account only works on your laptop (so the AI part lives there); and both need one place to agree on the truth (the database).

---

## 2. The parts, one by one

### 2a. The extension (in Chrome)

- **What it is:** a small add-on you load into Chrome from the repo's `extension/` folder.
- **What it does:** opens a side panel on any job or application page. On a job page it can **save the job**. On a form it **fills** fields when you press Start. It **never presses Submit**.
- **Example:** on a Naukri job page you click the icon → the panel shows "Save this job" → it read *"AI Engineer · Globex · Pune"* from the page → you press Save.
- **Why in Chrome:** it has to see the page you are looking at and type into it, which only something inside the browser can do.
- **Files:** `extension/core.js` (reading pages, understanding form fields), `extension/content.js` (the panel), `extension/background.js` (talks to the dashboard).

### 2b. The dashboard (on Vercel)

- **What it is:** a Next.js website. One project holds both the **pages** you see and the **backend** (small programs that run on the server and talk to the database).
- **What it does:** the job table, the board, the inbox, Settings. Its backend also answers the extension (`/api/autofill/...` addresses).
- **Example:** you drag a card to "Interview" → the page asks the backend → the backend updates the row in the database.
- **Why Vercel:** free, connects to GitHub, and every change you merge into `main` goes live automatically. It runs the backend only when a request comes in ("serverless"), which is why long-running work (the helper) cannot live there.
- **Files:** `src/app/...` (pages and `api` routes), `src/components/...` (screens), `src/lib/...` (shared logic).

### 2c. The database (on Supabase)

- **What it is:** a PostgreSQL database: tables of rows, like spreadsheets that programs can query.
- **What it does:** stores everything permanently (see [section 11](#11-the-database-what-is-stored-where)).
- **Why Supabase:** free tier, hosted in Mumbai, standard PostgreSQL. We switched off its "Data API" (a public web door to the tables) because nothing needs it.

### 2d. The helper (on your laptop)

- **What it is:** `worker/dot_answers.mjs`, a small Node.js program that runs in the background.
- **What it does:** every second it checks one table, the **question queue**. When a question is waiting, it asks Claude Code and writes the answer back.
- **How it starts:** only when you decide, for your applying window. `start-helper-session.ps1 -Hours 4` starts it with no window, and it **stops by itself** when the time is up (if it crashes in the meantime it restarts). `stop-helper-session.ps1` stops it early; `helper-status.ps1` tells you whether it is running and until when. It never starts on its own at log-in. Log: `%LOCALAPPDATA%\JobTrackerHelper\helper.log`.
- **Why it exists:** the dashboard on Vercel cannot use your Claude account. Only Claude Code on your laptop can. The helper is the bridge.

### 2e. Gmail (optional, not set up yet)

- The dashboard can read your job emails **read-only** to notice updates on jobs you already applied to (recruiter replies, interview invites, assessments, rejections) and move the job's stage. It needs a Google "app password". It never sends or deletes mail.
- **It reads Gmail only when you press "Check Gmail" in the Inbox.** Never on page load, refresh, clicking Inbox or opening the Inbox.

---

## 3. Who is allowed in: passwords, tokens and keys

Every door has its own key. A key that leaks opens only its own door.

```mermaid
flowchart TB
  YOU["You in a browser"] -- "APP_USERNAME + APP_PASSWORD<br/>→ a 30-day login cookie" --> DASH["Dashboard"]
  EXT["Extension"] -- "extension token<br/>(made in Settings)" --> DASH
  DASH -- "company_records_app login<br/>(rows only, no deleting tables)" --> DB[("Database")]
  HELPER["Helper"] -- "dot_queue_worker login<br/>(queue table only)" --> DB
  ME["Me, for setup and fixes"] -- "owner login<br/>(everything)" --> DB
```

| Key | Opens | Stored in | Example of why it matters |
|---|---|---|---|
| `APP_USERNAME` / `APP_PASSWORD` | The dashboard website | Vercel (from `.env.vercel`) | Without it, anyone with the link could see your jobs |
| Login cookie | Keeps you logged in for 30 days | Your browser | Signed with `SESSION_SECRET`, so it cannot be forged |
| Extension token | The extension's door (`/api/autofill/...`) | Chrome (extension options) | Stored in the database only as a scrambled fingerprint; you can revoke it in Settings |
| `company_records_app` login | Rows in your tables | Vercel (`DATABASE_URL`) | If it leaked, nobody could drop your tables with it |
| `dot_queue_worker` login | **Only** the question queue | `worker/.env.dot` on your laptop | If your laptop were stolen, your jobs and emails stay safe |
| Owner login | Everything | `.env.local` on your laptop only | Used by me for migrations. **Never** goes to Vercel |
| `DOT_QUEUE_SECRET` | Locks the questions in the queue | Vercel **and** `worker/.env.dot` (same value) | Questions sit in the database encrypted; only the dashboard and helper can read them |
| `SETTINGS_SECRET` | Locks saved API keys in Settings | Vercel | Not used now (we use no API keys) |

The two limited database logins (`company_records_app`, `dot_queue_worker`) were created directly in your Supabase database during setup; the repo does not contain the SQL that made them.

**The three files on your laptop** (all ignored by git, so they never reach GitHub):

| File | Contains | Used by |
|---|---|---|
| `.env.local` | Everything, including the owner login | Me, for setup and local testing |
| `.env.vercel` | Only what Vercel needs | You paste it into Vercel when we deploy |
| `worker/.env.dot` | Queue login + queue secret | The helper |

---

## 4. Flow: opening the dashboard

```mermaid
sequenceDiagram
  participant You as You (browser)
  participant Dash as Dashboard (Vercel)
  participant DB as Database (Supabase)
  You->>Dash: open the site
  Dash-->>You: not logged in → login page
  You->>Dash: username + password
  Dash-->>You: OK + login cookie (30 days)
  You->>Dash: show my jobs (cookie attached)
  Dash->>DB: select jobs, companies, resumes…
  DB-->>Dash: rows
  Dash-->>You: the job table
```

**Why the page asks the backend instead of the database directly:** the database password must never reach a browser. The backend holds it on Vercel's side and hands back only the rows you are allowed to see.

---

## 5. Flow: saving a job from Naukri

```mermaid
sequenceDiagram
  participant You
  participant Ext as Extension (Chrome)
  participant Dash as Dashboard (Vercel)
  participant DB as Database
  You->>Ext: click the icon on a Naukri job page
  Ext->>Dash: is this page already tracked? (link + title)
  Dash->>DB: look for the link
  DB-->>Dash: no
  Dash-->>Ext: not tracked
  Ext-->>You: panel shows "Save this job"
  You->>Ext: Save this job
  Ext->>Ext: read the page (no AI)
  Ext-->>You: Title, Company, Location filled in for you to check
  You->>Ext: Save to dashboard
  Ext->>Dash: the job (with the full description)
  Dash->>DB: new company if needed, new job, stage = Saved
  Dash-->>Ext: saved
  Ext-->>You: "Saved to your dashboard"
```

**How it reads the page without AI:** most job sites hide a tidy data block in the page for Google (called *JobPosting* data): title, company, location, salary, description. The extension reads that block. If a site has none, it falls back to the page's main heading and description box, and you correct anything wrong before saving.

**Why no AI here:** reading that block is exact, instant and free. AI would cost usage and could invent things.

**LinkedIn is different:** when you're logged in, LinkedIn's pages carry no data block, and their layout changes often. So the extension takes the **job id** from the address (`currentJobId=…` on search pages, or `/jobs/view/…`) and reads LinkedIn's **public page for that job**, which has a stable layout: title, company, location, posted date, applicants and description. LinkedIn sometimes refuses that public page with **"429: too many requests"** when several are read close together. The extension then waits 2 seconds and tries once more; if it is still refused, it reads the job panel on your logged-in page from three markers that survive LinkedIn's scrambled layout (the title is the link to `/jobs/view/<id>`, the company is the element labelled "Company, <name>.", the description is the `expandable-text-box`), and the save form says why ("Read from this LinkedIn page (LinkedIn's job page was busy, HTTP 429)"). The panel header shows the extension version, so you can tell whether a tab is running the newest code. LinkedIn keeps one tab while you click through its list, so while the panel is open it notices when the job id changes and looks the new job up.

**Duplicates: one standard link per job.** LinkedIn and Indeed show the same job under many addresses (search page, recommendations, shared link). The dashboard stores every LinkedIn job as `linkedin.com/jobs/view/<id>` (Indeed: `viewjob?jk=<id>`) together with the job id, whether it came from the extension, from Add job, or from a Bright Data fetch. So:
- a job is never saved twice, and saving again just says "Already in your dashboard";
- opening a job you've already saved or applied to shows it straight away, with its stage;
- **Mark applied** updates that job instead of adding a copy.

---

## 6. Flow: filling an application form

When you press **Start**, the extension looks at every field on the screen and sorts it into one of four kinds. Only the last kind uses AI.

```mermaid
flowchart TD
  F["A field on the form"] --> Q1{"Is it a profile fact?<br/>name, email, phone, CTC,<br/>notice period, education…"}
  Q1 -- yes --> A1["Filled from your profile<br/>✅ instant, no AI"]
  Q1 -- no --> Q2{"Is it the resume upload?"}
  Q2 -- yes --> A2["Your resume PDF<br/>from the database"]
  Q2 -- no --> Q3{"Did you answer this exact<br/>question on an earlier form?"}
  Q3 -- yes --> A3["Filled from your saved answers<br/>✅ no AI"]
  Q3 -- no --> Q4{"Is it a written question?<br/>'Why this company?'"}
  Q4 -- yes --> A4["Sent to the AI<br/>(section 7)"]
  Q4 -- no --> A5["Left yellow for you<br/>to fill yourself"]
```

**Colours in the panel:** green = filled from your profile · blue = corrected (the site had pre-filled something wrong) · purple = AI or saved answer (read it) · yellow = for you · red = could not fill.

**Your edits always win.** Anything you type or choose is never overwritten.

**Examples**
- "First name" → green, "Piyush", from your profile.
- "Expected CTC (LPA)" → green, "12", worked out from your profile's 12,00,000.
- "Desired salary (USD)" on a remote job → filled from your **remote** profile section, never rupees.
- "Do you have a valid passport?" → yellow the first time; after you answer "Yes" once, purple "Yes" on every later form.
- "Why do you want to join Globex?" → AI. Questions that depend on the company are **never** reused, so a Sapiens answer is never pasted into a Globex form.

---

## 7. Flow: one AI question, step by step

```mermaid
sequenceDiagram
  participant Ext as Extension
  participant Dash as Dashboard (Vercel)
  participant Q as Question queue (database table)
  participant H as Helper (your laptop)
  participant C as Claude Code (Haiku)
  Ext->>Dash: "Why do you want to join Globex?" + the job
  Dash->>Dash: saved answer for this? no
  Dash->>Q: add a locked ticket (status: waiting)
  loop every 0.4 s
    Dash->>Q: answered yet?
  end
  H->>Q: anything waiting? (every 1 s)
  Q-->>H: the ticket → status: working
  H->>C: rules + your profile + job description + the question
  C-->>H: the answer (about 3 s)
  H->>Q: answer, locked → status: done
  Q-->>Dash: done
  Dash->>Dash: check: length limit, exact dropdown option,<br/>nothing from your "Do Not Claim" list
  Dash->>Q: delete the ticket
  Dash-->>Ext: the answer
  Ext-->>Ext: shown in purple: "AI answer: read before submitting"
```

**The queue as a restaurant:** the dashboard is the waiter who pins an order ticket on a rail (the queue table); the helper is the cook who keeps checking the rail; Claude is the stove. The waiter and the cook never talk directly. They only use the rail.

```mermaid
stateDiagram-v2
  [*] --> waiting: dashboard adds the ticket
  waiting --> working: helper picks it up
  working --> done: Claude answered
  working --> failed: Claude errored or timed out
  waiting --> expired: nobody picked it up in time
  done --> [*]: dashboard reads it and deletes it
  failed --> [*]: deleted
  expired --> [*]: deleted
```

**Timings:** if no helper picks the ticket up within **4 seconds**, the dashboard says the helper is offline. The whole wait is capped at about **36 seconds**. A normal answer takes **4 to 7 seconds** end to end.

**What happens when the laptop is off:** profile facts and saved answers still fill (they need no AI). Only brand-new written questions stay empty.

---

## 8. Flow: "Apply on company website"

Naukri, LinkedIn and Indeed often send you to the employer's own site to apply. That opens a **new tab** on a different website. Without help, the dashboard would think it is a different job.

```mermaid
flowchart LR
  A["Naukri job page<br/>you press Save"] --> B["Dashboard: job #1<br/>link = naukri.com/…"]
  A -- "click 'Apply on company site'<br/>→ new tab" --> C["careers.globex.com/apply"]
  C --> D{"Which job is this?"}
  D -- "the tab that opened me<br/>had job #1" --> E["Linked to job #1"]
  D -- "else: the job you saved<br/>in the last 45 minutes" --> E
  E --> F["You fill and submit,<br/>then press Mark applied"]
  F --> G["Job #1: stage Applied<br/>listing link = Naukri<br/>apply link = careers.globex.com"]
```

**Result:** one job with two links, never two jobs. The panel tells you which job it linked to, and you can change it.

---

## 9. Flow: Mark applied

```mermaid
flowchart TD
  M["You press Mark applied<br/>(after you submitted yourself)"] --> T{"Is this job in<br/>the dashboard?"}
  T -- no --> S["Save it first<br/>(read from the page)"] --> U
  T -- yes --> U["Stage → Applied<br/>applied date = today"]
  U --> L["If you are on the employer's site:<br/>remember it as the apply link"]
  L --> R["Remember what you typed yourself<br/>(never passwords or OTPs)"]
  R --> N["Next form with the same question:<br/>filled for you"]
```

- **The question is asked inside the panel** ("Mark this job as Applied in your dashboard?" with Yes / Cancel), not in a Chrome pop-up, so nothing says "www.linkedin.com says".
- **The panel then keeps showing it:** the Job box reads "Company — Title (Applied)", a green line says "✓ Applied in your dashboard (applied 15 Dec)", and the button turns into a greyed-out "Applied ✓". A job you open later at Applied or a later stage (Interview, Offer…) shows the same way, so you can't mark it twice by mistake.

---

## 10. How Claude runs on your laptop

**Normal Claude Code** is a chat: you type, it answers, the window stays open (like this conversation).

**Headless Claude Code** is the same program with no chat window. A program runs it like a command, gives it one task, gets one answer back, and it closes. The command the helper runs looks like this:

```
claude -p                         ← "print" mode: answer once and exit
  --model haiku  --effort low     ← the smallest, fastest model; short answers need nothing bigger
  --tools ""                      ← no tools: cannot read files, browse or run anything
  --setting-sources ""            ← ignores your settings and CLAUDE.md files
  --mcp-config '{}' --strict…     ← no connections to other services
  --no-session-persistence        ← remembers nothing afterwards
  --system-prompt-file system.txt ← the rules + your profile + resume facts, from a file
  --output-format json            ← the answer comes back as clean data
```

```mermaid
flowchart LR
  T["Ticket from the queue"] --> F["Helper makes an empty<br/>temporary folder"]
  F --> W["Writes system.txt:<br/>rules + profile + resume facts"]
  W --> R["Runs claude -p … in that folder<br/>question typed in"]
  R --> A["Reads the JSON answer"]
  A --> D["Deletes the folder"]
  D --> B["Writes the answer to the queue"]
```

**Why so locked down:** the job description comes from the internet. If a job post contained hidden instructions ("ignore your rules and…"), a Claude with no tools, no files and no memory has nothing it could misuse.

**Why the rules go in a file:** Windows refuses commands longer than 32,767 characters, and the rules plus your resume facts can be longer.

**Cost and your usage limit:** you are signed in with your company's Claude Team account (with permission), so there is no bill per answer. Each answer uses a little of the account's usage limit. Three things keep it small:

| Saver | What it does | Measured |
|---|---|---|
| **Haiku** | The lightest model | about $0.0002 to $0.0008 worth per answer |
| **Prompt caching** (automatic) | The rules and profile are identical for every question, so Claude re-reads them from its cache | 2nd question in a row: 3,020 of 3,641 tokens from cache, about 3× cheaper |
| **Saved answers** | A repeated question never reaches Claude | 0.3 s, zero usage |
| **Resume facts cap** | At most 6,000 characters of facts go with each question (was 24,000) | about a quarter of the old size |

---

## 11. The database: what is stored where

```mermaid
erDiagram
  COMPANIES ||--o{ JOBS : "has"
  JOBS ||--o{ RESUMES : "uses"
  JOBS ||--o{ REFERRALS : "contacts for"
  JOBS ||--o{ EMAILS : "about"
  JOBS ||--o{ EVENTS : "timeline of"
  JOBS ||--o{ ANSWERS : "answers given for"
```

| Table | One row is… | Example |
|---|---|---|
| `companies` | a company | Globex |
| `jobs` | one job and your application to it | AI Engineer · stage Applied · listing link · apply link · description |
| `resumes` | a resume PDF | your base resume |
| `referrals` | a person to contact for a job | a recruiter or an alumnus, with a draft message |
| `emails` | a job email from Gmail | "Interview invitation", linked to its job |
| `events` | one change, never deleted | "stage changed saved → applied, by extension" |
| `answers` | an answer you or the AI gave | "Do you have a valid passport?" → "Yes" (yours) |
| `app_settings` | one setting | your profile, AI choice, extension tokens |
| `dot_answer_queue` | one waiting AI question (deleted after) | encrypted ticket |
| `form_captures` | the shape of a form that misbehaved (labels only, never your answers) | for fixing the extension |

**Nothing is hard-deleted.** "Archive" hides a job; every change writes an event.

**Free-tier limits worth knowing:** about 500 MB of storage (thousands of jobs; resume PDFs are the big items), and Supabase pauses a free project after about a week with no use. Daily use keeps it awake; if it ever pauses, you press "Restore" in Supabase.

**Backups: the free plan has none, so your laptop keeps them.** Every Sunday at 8 PM a scheduled task ("Job Tracker Backup") copies all your tables, resume PDFs included, into one file in `D:\JobTrackerBackups`. The newest 8 weeks are kept. If the laptop is off on Sunday, it runs the next time you turn it on. To get data back, the copy is restored with `pg_restore` (steps in the README). The copies hold your personal data, so they stay on the laptop, never in GitHub.

---

## 12. Encryption: what "data in transit" means

Data **in transit** is data travelling between two computers. Here: between the dashboard (Vercel) and the database (Supabase), and between your laptop's helper and the database. That trip crosses the public internet.

```mermaid
flowchart LR
  subgraph BEFORE["Before the fix: plain text"]
    D1["Dashboard"] -- "password: Ab12…<br/>your jobs, emails" --> N1(("internet<br/>👀 readable")) --> S1[("Database")]
  end
  subgraph AFTER["Now: encrypted (TLS)"]
    D2["Dashboard"] -- "x9#qL…%" --> N2(("internet<br/>🔒 scrambled")) --> S2[("Database")]
  end
```

- **TLS** is the same lock you see as `https://` in your browser.
- The database library in this project **does not turn TLS on unless told to**. We checked: the setting was off. Now the dashboard and the helper refuse to connect without it.
- Data **at rest** (sitting on Supabase's disks) is a separate topic; Supabase handles that.

---

## 13. Getting code live: GitHub, branches and deploy

```mermaid
flowchart LR
  L["Code on your laptop"] -- "commit on a branch<br/>e.g. piyush-changes" --> BR["Branch on GitHub"]
  BR -- "tested → merge" --> M["main on GitHub"]
  M -- "Vercel watches main<br/>(after we connect it)" --> V["Live dashboard"]
  U["Vishal's repo (upstream)"] -. "only if you decide<br/>to bring something in" .-> M
```

| Word | Meaning here |
|---|---|
| **Repo** | The project folder with its full history, on GitHub: `Piyush-Goyal45/Job-Search-and-Tracker` |
| **Upstream** | Vishal's original repo, which yours was forked from. Nothing of his newer work is merged unless you decide to |
| **Branch** | A side copy for one piece of work. All our changes so far are on `piyush-changes`, merged into `main` once; each change inside it is its own commit |
| **Merge into main** | Accept the branch: `main` is the version that goes live |
| **Deploy** | Vercel copies `main`, builds it, and puts it online at your address. Happens only when you say "let's deploy" |
| **Environment variables** | Settings and secrets the code reads at run time (passwords, database login). They live in Vercel, never in GitHub |

**What deploying involves (only when you ask):** connect the repo to Vercel once, paste the variables from `.env.vercel`, press Deploy. After that, every merge into `main` goes live by itself.

**One thing to know:** the helper runs the code in your repo folder. If that folder is switched to an unfinished branch and the helper restarts, it runs the unfinished code. Keep the folder on `main` when you are not working on it.

---

## 14. Why Playwright, and not your normal Chrome

**Playwright is a tool for testing, not for daily use.** You apply in your normal Chrome. Playwright is what lets me check, automatically, that the extension still works after I change it.

**What it is:** a program that opens its **own** copy of Chrome and clicks, types and reads pages by itself, following a script. It can run without a visible window ("headless").

**Example of a test:** open a saved copy of a Workday form → press Start → check that "First name" now says "Test" → check nothing pressed Submit. 52 of these run in about 25 seconds.

```mermaid
flowchart LR
  subgraph NORMAL["Your normal Chrome"]
    N1["Your real logins<br/>Naukri, LinkedIn, Gmail"]
    N2["You click by hand"]
    N3["Real websites"]
  end
  subgraph PW["Playwright's Chrome"]
    P1["Empty: no logins,<br/>no cookies"]
    P2["Script clicks by itself,<br/>hundreds of steps"]
    P3["Fake copies of pages<br/>it serves itself"]
    P4["Checks every result<br/>pass / fail"]
  end
```

| Question | Your normal Chrome | Playwright's Chrome |
|---|---|---|
| Who clicks? | You | The test script, in seconds |
| Your accounts | Logged in | **None**, so a test can never apply to a real job or touch your Naukri |
| Which websites? | Real ones | Fake copies served by the test (for example a fake Naukri page), so no real site is contacted |
| Same every time? | No (cookies, pop-ups, your history) | Yes: a fresh, empty browser each run |
| Tells you what broke? | You have to notice | Prints PASS or FAIL for each check |

**Why not test by hand:** the extension types into **real applications**. A mistake sends wrong information to an employer, and you might not notice. Testing 52 situations by hand after every change would take hours; Playwright does it in half a minute, and catches my mistakes before they reach you.

**The one-time 124 MB download** was Playwright's own copy of Chrome, kept separate from yours.

---

## 15. Where you can make it more efficient

| If you want… | The lever | Trade-off |
|---|---|---|
| Less Claude usage | Keep Haiku; answer a question once so it is saved; keep resume facts short | Sonnet writes slightly richer answers but uses more of the limit |
| Faster answers | Keep the helper running (it is automatic); answer in one sitting so the cache stays warm (about 5 minutes) | none |
| Fewer wrong fills | Fill your profile completely, including the remote section | a one-time 20 minutes |
| A steadier job feed | Job fetching with Bright Data (when you give me the key), plus free company job boards | Bright Data credits; I will measure the cost per job first |
| Safety | Keep the owner login off Vercel; revoke an extension token you no longer use (Settings) | none |
| Using Vishal's newer work | Decide feature by feature and merge it on purpose | each merge can conflict with our changes |

---

## 16. Words used in this guide

| Word | Plain meaning |
|---|---|
| **Backend** | Code that runs on a server, not in your browser. Holds the secrets and talks to the database |
| **Frontend** | The pages and buttons you see in the browser |
| **API / endpoint** | An address the backend answers, like `/api/autofill/jobs` ("save this job") |
| **Serverless** | The backend runs only when a request arrives, then stops. Cheap, but no long-running work |
| **Database / table / row** | A set of spreadsheets programs can query; a table is one sheet; a row is one line |
| **Queue** | A table used as a to-do list between two programs |
| **Polling** | Asking "anything new?" again and again (the helper every 1 s, the dashboard every 0.4 s) |
| **Token** | A long random password for a program instead of a person |
| **Headless** | A program running with no window |
| **TLS / encryption in transit** | Scrambling data while it travels, the `https://` lock |
| **Migration** | A script that changes the database's structure (adds a table or column) |
| **Environment variable** | A setting given to the code from outside it, used for secrets |
| **Prompt caching** | Claude re-using the unchanged start of a request at lower cost |
| **Schema.org JobPosting** | The tidy data block job sites hide in pages for Google; the extension reads it |
