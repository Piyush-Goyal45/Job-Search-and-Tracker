# dot Apply Assistant (Chrome extension)

Fills job applications from your Company Records profile when **you** press Start. It never presses Next, Save or Submit, and it does not watch the page.

## Install (once)
1. Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick this `extension/` folder.
2. Dashboard → **Settings → Chrome extension → Create token**, copy it.
3. Extension options (right-click the dot icon → Options): your dashboard URL (from Vercel, e.g. `https://your-dashboard.vercel.app`), paste the token, **Save and test**. It should say "Connected. Filling as <your name>".

To update from a ZIP, extract it, then replace the files in the **same folder Chrome already loads**. Keep the same folder path so Chrome keeps your token. Open `chrome://extensions`, click the reload ↻ icon on dot Apply Assistant, then refresh any application tab. If you load a different folder instead, disable the old copy and connect the new one in Options.

## What updates from the dashboard

The extension rereads the saved profile at Start. Edit names, addresses, education and employment entries, verified skills, literal skill aliases and the unlabeled-address preference in Settings. These are data changes and do not require a ZIP or a reload. Changes to how the extension detects or fills browser widgets still require a browser release. The extension does not download or execute scripts from the dashboard.

## Editable application profile

Company Records → **Settings → Your details → Application autofill profile** has education and employment history, separate current and permanent addresses, skills, industries and IT specializations. Press **Save details** after editing. The extension uses the verified entries rather than asking AI to guess facts. It fills each repeatable history record once, preserves existing values, and adds supported skills only when it can verify the site's selection. Unclear fields stay available for manual review.

## Use
1. Open the application form (Easy Apply modal, Naukri chatbot, Workday page…).
2. Click the dot icon or press **Alt+Shift+F**. This only opens the panel. **Nothing is filled yet.**
3. Pick the job in the panel if it wasn't matched, then press **Start**. dot fills what is on screen **once** and then leaves the page alone: it doesn't watch it and doesn't follow you to the next page.
4. The panel shows every field: green = filled from your profile, blue = corrected (the site pre-filled something wrong), purple = AI answer (read it), yellow = for you, red = couldn't fill.
   Edit any value in the panel, or **Rewrite with AI**. Click a label to jump to the field.
   If an AI answer stays blank, click **Ask dot** on that row or beside the focused field.
5. **Your edits are yours.** Anything you type, choose or click is never overwritten, not by Start, not by **Fill new fields**, and not when the site redraws a field.
6. On the next step or the next question, press **Fill new fields** in the panel. Only fields you haven't touched are filled.
7. Submit yourself, then **Mark applied** (sets the stage and applied date in the dashboard).
8. Press **✕** to close. dot stops completely and removes its outlines.
**Capture for dot** sends only the form's structure (labels, field types, options; never your answers) so dot can add a test for a site that misbehaves.

## Files
- `core.js`: form engine without chrome APIs (scan, classify, match options, set values for React/Angular/Vue, custom dropdowns, typeaheads, shadow DOM).
- `content.js`: runs in every frame after Start; the review panel (shadow DOM, top frame).
- `background.js`: service worker; the only place the token is used (`/api/autofill/*`).

## Tests
```
npx playwright test -c extension/test/playwright.config.ts           # rules + 15 platform replicas + 6 saved real forms
LIVE=1 npx playwright test -c extension/test/playwright.config.ts    # also opens 5 real public forms (fills only, never submits)
E2E_DB_SCHEMA=test_ext npx playwright test e2e/autofill.spec.ts e2e/extension.spec.ts   # API + the real unpacked extension (test schema only)
```
`extension/test/dump.mjs <file.html> [host]` prints how the engine reads a form; `make-baseline.mjs` refreshes `fixtures/live/expected.json` after a reviewed rule change.
Replica forms in `fixtures/synthetic/` reproduce sign-in-only sites (LinkedIn, Naukri, Indeed, Workday, iCIMS, Taleo, SuccessFactors, SmartRecruiters, BambooHR, Internshala, Wellfound, Foundit, Shine, Apna, Hirist) including their widget behaviour (`widgets.js`).
