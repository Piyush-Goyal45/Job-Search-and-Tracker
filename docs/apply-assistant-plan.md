# dot Apply Assistant: Chrome extension plan (v1)

Goal: open an application page, press **Start**, review the filled form, fix a few yellow fields, submit yourself. Nothing runs automatically and nothing is ever submitted by the extension.

## 1. Pieces
| Piece | Where it lives | What it does |
|---|---|---|
| Chrome extension (Manifest V3) | `extension/` folder in the Company-records repo; you load it once with "Load unpacked" | **Start** button, reads the form, fills it, shows the review panel |
| Autofill API | Company Records (Vercel), new routes under `/api/autofill/*` | Matches the job, returns values for each field, calls the AI for written answers |
| Profile & settings | Company Records → new **Settings** page | Your fixed answers, resume facts, AI provider/model/reasoning, extension token. Edit any time |
| AI keys | Vercel environment variables (server only) | Never inside the extension or the browser |

## 2. Flow when you press Start
1. **Read the page**: every input, textarea, select, radio/checkbox group, file input, custom dropdown (role=combobox/listbox), across same-origin iframes and open shadow DOM. Each field gets: label text (label/aria-label/placeholder/nearby text), type, options, required flag, current value.
2. **Find the job**: match the page URL / company / title against Company Records (url, apply_url, company). If unsure, the panel asks you to pick the job once and remembers the domain.
3. **Classify each field** (no AI, rules first): name, email, phone, city, LinkedIn, GitHub, portfolio, education (college, degree, CGPA, years), experience (company, title, dates), skills, notice period, current/expected CTC, relocation, work authorization, gender, disability, "how did you hear", resume upload, cover letter, free-text question.
4. **Fill fixed fields from your profile** (exact values, no AI). Dropdowns/radios are matched to the closest option ("30 days" → "1 month"; "Male"; "Yes"). If no option matches well, the field is left empty and marked yellow.
5. **Written questions → AI**, one batched call per page: question text + character limit + job description from the dashboard + your master resume facts + Do Not Claim list + the resume attached to that job. Output: short, natural first-person answers, only true facts. Each answer is saved on the job in the dashboard (Answers tab), and reused if the same question comes again.
6. **Resume upload**: attaches that job's PDF (`vishal_sharma_<company>.pdf` when tailored).
7. **Check pre-filled fields**: when a site parsed your resume itself, compare with your profile; wrong values are corrected and marked blue ("fixed").
8. **Review panel** (side panel): every field with value, source (Profile / AI / Resume / Fixed), and status: green = confident, yellow = check, blue = corrected, red = couldn't fill. Buttons: Regenerate answer, Shorten, Edit, Jump to field.
9. After you submit, **Mark Applied** in the panel sets the job's stage and applied date in the dashboard.

## 3. Platforms (all the ones we scrape)
Generic engine covers most; small adapters only where the site is unusual.
| Platform | Approach |
|---|---|
| Company career pages via Greenhouse, Lever, Ashby, SmartRecruiters, Workable, BambooHR (from HiringCafe, Wellfound, Glassdoor, Reddit links) | Generic engine |
| Wellfound, Internshala, Foundit, Shine, Apna, Hirist | Generic engine + small tweaks found in testing |
| LinkedIn Easy Apply | Adapter: multi-step modal, page-by-page fill, "Next" stays your click |
| Naukri | Adapter: chatbot-style recruiter questions + apply sidebar |
| Indeed (and Glassdoor Easy Apply, which uses Indeed's flow) | Adapter: multi-page Indeed Apply |
| Workday, iCIMS, Taleo, SuccessFactors | Adapter: custom dropdowns, date pickers, multi-page; Phase 3 |

## 4. AI providers (pick in Settings; change any time)
| Provider | Key from | Notes |
|---|---|---|
| Google Gemini | aistudio.google.com/apikey | Free tier available; reasoning = thinking budget |
| Anthropic Claude | console.anthropic.com → API Keys | Paid per use; reasoning = extended thinking |
| OpenAI | platform.openai.com/api-keys | Paid per use; reasoning = low/medium/high |
| OpenCode Zen | opencode.ai → Zen → API key | One key for many models, some free; models listed live from the gateway |
Settings shows **provider → model (live list from the provider) → reasoning level**, plus a "Test" button. A ChatGPT Plus or Claude Pro subscription does not include API access; API keys are billed separately.

## 5. Safety rules built in
- Start button only. Never clicks Submit/Apply/Next on its own. Never runs on pages you didn't start it on.
- Truth: answers only use profile and master-resume facts; Do Not Claim list enforced by a post-check (an answer mentioning Java, Python, Redux, Jest, etc. as your experience is rejected and regenerated once).
- Unsure = leave empty + yellow, never a guess in the wrong field.
- Keys stay on the server; the extension uses a revocable token you paste once.

## 6. Testing (so the version you get works)
1. **Unit tests**: field classifier and option matcher on 300+ real labels; value formatting (dates, phone, CTC in lakhs vs rupees).
2. **Fixture tests**: saved application forms per platform, filled in a headless browser and checked field by field. Public forms (Greenhouse, Lever, Ashby, Workday, SmartRecruiters…) I capture myself from your Ready jobs. Login-only forms (LinkedIn, Naukri, Indeed, Internshala, Foundit, Apna, Shine, Hirist, Wellfound): the extension has a **Capture for dot** button that sends only the form structure (labels, field types, options; no personal data) so I can build fixtures without your passwords.
3. **Framework checks**: React/Angular/Vue controlled inputs, custom dropdowns, file upload, multi-step forms, iframes.
4. **AI checks**: 50 real questions; every answer checked for length limits, first person, no invented facts, no Do Not Claim items.
5. **Acceptance bar per platform**: 0 values in the wrong field; ≥95% of fixed fields filled correctly; every written question answered; resume attached. A platform ships only after it passes.
6. **Your beta**: 10 real applications across platforms; you send me anything wrong, I fix and re-run all tests; repeat until clean.

## 7. Phases
| Phase | Scope | Done when |
|---|---|---|
| 0 | Settings page, profile, keys, provider/model/reasoning picker, answers API, Answers tab | Tests pass; keys tested |
| 1 | Extension: Start, generic engine, review panel, Mark Applied, Capture for dot; ATS forms + Wellfound/Internshala/Foundit/Shine/Apna/Hirist | Fixture bar met |
| 2 | LinkedIn Easy Apply, Naukri, Indeed/Glassdoor adapters; pre-filled field correction | Fixture bar met |
| 3 | Workday, iCIMS, Taleo, SuccessFactors | Fixture bar met |
| Beta | Your 10 real applications, fixes | No open bugs |
Each phase arrives as a PR you merge; the extension updates by reloading it.
