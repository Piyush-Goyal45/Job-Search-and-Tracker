import { expect, test } from "@playwright/test";
import { login, row } from "./helpers";

test("W1 inbox page: link an unmatched email, then read / not read sections", async ({ page }) => {
  test.setTimeout(90_000);
  await login(page);
  const fetched=page.waitForResponse((r)=>r.url().endsWith("/api/emails") && r.request().method()==="GET",{timeout:35_000});
  await page.getByTestId("stat-mail").click();
  await expect(page).toHaveURL(/\/inbox\?tab=unmatched/);
  expect((await fetched).ok()).toBeTruthy();
  await expect(page.getByRole("button",{name:"Check Gmail"})).toBeVisible();
  const unmatched=page.getByTestId("inbox-mail").filter({hasText:"Software Engineer application received"});
  await expect(unmatched).toBeVisible();
  const select=unmatched.getByRole("combobox",{name:/Link .* to job/});
  const value=await select.locator("option").filter({hasText:"Bain & Company"}).first().getAttribute("value");
  await select.selectOption(value!);
  await expect(page.getByText("Nothing here.")).toBeVisible();
  await page.getByTestId("inbox-tab-unread").click();
  const msg=page.getByTestId("inbox-mail").filter({hasText:"Software Engineer application received"});
  await expect(msg.getByRole("button",{name:/Bain & Company/})).toBeVisible();
  await msg.getByRole("button",{name:"Mark read"}).click();
  await expect(page.getByTestId("inbox-mail").filter({hasText:"Software Engineer application received"})).toHaveCount(0);
  await page.getByTestId("inbox-tab-read").click();
  const read=page.getByTestId("inbox-mail").filter({hasText:"Software Engineer application received"});
  await expect(read.getByRole("button",{name:"Mark not read"})).toBeVisible();
  await expect(read.getByTestId("open-in-gmail")).toHaveAttribute("href",/^https:\/\/mail\.google\.com\/mail\/.*#all\/[0-9a-f]+$/);
});

test("W2 Couldn’t apply saves reason and retry from Home without an applied date", async ({ page }) => {
  test.setTimeout(90_000);
  await login(page);
  const r=row(page,"ADA");
  const jobId=await r.getAttribute("data-job-id");
  const saved=(field:string)=>page.waitForResponse((res)=>res.url().endsWith("/api/jobs/"+jobId) && res.request().method()==="PATCH" && field in res.request().postDataJSON(),{timeout:30_000});
  const stageSaved=saved("stage");
  await r.getByTestId("stage-select").selectOption("blocked");
  expect((await stageSaved).ok()).toBeTruthy();
  await r.getByLabel("Why couldn’t you apply?").fill("Career site down");
  const reasonSaved=saved("blocked_reason");
  await r.getByLabel("Why couldn’t you apply?").press("Enter");
  expect((await reasonSaved).ok()).toBeTruthy();
  const dateSaved=saved("follow_up_at");
  await r.getByLabel("Retry date").fill("2027-01-02");
  expect((await dateSaved).ok()).toBeTruthy();
  await page.reload();
  await page.getByRole("tab",{name:/Couldn’t apply/}).click();
  await expect(row(page,"ADA").getByLabel("Why couldn’t you apply?")).toHaveValue("Career site down");
  await expect(row(page,"ADA").getByLabel("Retry date")).toHaveValue("2027-01-02");
  const staged=await (await page.request.get("/api/jobs")).json();
  const ada=staged.find((j:{id:string})=>j.id===jobId);
  expect(ada.stage).toBe("blocked");
  expect(ada.applied_at).toBeNull();
  await page.getByRole("link",{name:"Board"}).click();
  await expect(page.getByTestId("col-blocked").getByText("Career site down")).toBeVisible();
});

test("W3 guide, resume change note and posted salary are discoverable", async ({ page }) => {
  await login(page);
  await page.getByRole("button",{name:"Stage guide"}).click();
  await expect(page.getByRole("dialog",{name:"Stage guide"}).getByText("You tried to apply but couldn’t submit.",{exact:false})).toBeVisible();
  await page.keyboard.press("Escape");
  const r=row(page,"Bain & Company");
  await expect(r.getByText("₹12 lakh–₹15 lakh/year")).toBeVisible();
  await r.getByLabel("What changed in the resume").click();
  await expect(r.getByText("Original kept — no tailoring needed.")).toBeVisible();
});

test("W4 Gmail endpoint requires an authenticated session",async ({ request }) => {
  expect((await request.post("/api/emails/sync")).status()).toBe(401);
});

test("W5 Gmail rules avoid ambiguous job titles and skip promotions", async () => {
  const { identify, mailStage }=await import("../src/lib/gmail-rules");
  const companies=[{id:"c",name:"ExampleLabs"}];
  const jobs=[{id:"a",companyId:"c",title:"Frontend Developer",externalId:"4495751848"},{id:"b",companyId:"c",title:"Backend Engineer",externalId:"4497612704"}];
  expect(identify("jobs-noreply@linkedin.com","Application sent to ExampleLabs","",companies,jobs)).toMatchObject({jobId:null,exact:false});
  expect(identify("jobs-noreply@linkedin.com","Application sent to ExampleLabs","Frontend Developer",companies,jobs)).toMatchObject({jobId:"a",exact:true});
  expect(identify("jobs-noreply@linkedin.com","Application sent to ExampleLabs","",companies,jobs,"https://www.linkedin.com/jobs/view/4497612704/")).toMatchObject({jobId:"b",exact:true});
  expect(identify("promo@example.com","Job alert: New jobs","",companies,jobs)).toBeNull();
  expect(mailStage("interview","applied_ack")).toBeUndefined();
  expect(mailStage("blocked","applied_ack")).toBe("applied");
});

test("W6 an application receipt is never read as an interview", async () => {
  const { classify }=await import("../src/lib/gmail-rules");
  // 6 Dec: Wellfound receipt moved Cliperact to Interview
  expect(classify("Application to Cliperact successfully submitted","Your application has been submitted! If there's a match, we will make an email introduction. Interview tips inside.")).toBe("applied_ack");
  expect(classify("Your application to Acme","Read our interview prep guide")).toBe("applied_ack");
  expect(classify("Next steps","We'd like to invite you to a technical interview next week")).toBe("interview");
  expect(classify("Interview scheduled: Frontend Developer","")).toBe("interview");
  expect(classify("Update from Acme","Unfortunately we will not be moving forward")).toBe("rejection");
  expect(classify("Hello","Check out 5 interview tips for developers")).toBe("other");
});

test("W7 inbox is a full page with three sections and Gmail links", async ({ page }) => {
  await login(page);
  await page.goto("/inbox");
  for (const t of ["unread","read","unmatched"]) await expect(page.getByTestId(`inbox-tab-${t}`)).toBeVisible();
  await page.getByTestId("inbox-tab-unmatched").click();
  await expect(page).toHaveURL(/tab=unmatched/);
  const { gmailLink }=await import("../src/lib/gmail-link");
  expect(gmailLink("1883819641861999800","me@example.com")).toBe("https://mail.google.com/mail/?authuser=me%40example.com#all/" + BigInt("1883819641861999800").toString(16));
  expect(gmailLink("not-an-id")).toBeNull();
});

test("W8 Home shows application stats (today, week, total, platforms)", async ({ page }) => {
  await login(page);
  const box=page.getByTestId("apply-stats");
  await expect(box).toBeVisible();
  for (const k of ["applied-today","applied-7days","applied-total"]) await expect(box.getByTestId(k)).toBeVisible();
  await expect(box.getByTestId("applied-by-platform")).toBeVisible();
  await page.screenshot({ path: "test-results/home-stats.png", fullPage: false });
});

test("W9 settings: profile, AI choice, keys masked, extension token guards the autofill API", async ({ page, request }) => {
  await login(page);
  await page.goto("/settings");
  await expect(page.getByTestId("ai-settings")).toBeVisible();
  await expect(page.getByTestId("ai-provider").locator("option")).toHaveCount(5);
  const notice = `${30 + (Date.now() % 50)} days`;
  await page.getByTestId("p-notice_period").fill(notice);
  await page.getByTestId("profile-save").click();
  await expect(page.getByText("Details saved")).toBeVisible();
  const settingsResp = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "GET");
  await page.reload();
  const sr = await settingsResp;
  expect(sr.status(), await sr.text()).toBe(200);
  await expect(page.getByTestId("p-notice_period")).toHaveValue(notice);
  const html = await page.content();
  if (process.env.GEMINI_API_KEY) expect(html).not.toContain(process.env.GEMINI_API_KEY);
  expect((await request.get("/api/autofill/profile", { headers: { cookie: "" } })).status()).toBe(401);
  page.once("dialog", (d) => d.accept());   // a token may already exist (other specs): confirm replacing it
  await page.getByTestId("token-btn").click();
  const token = (await page.getByTestId("new-token").textContent())!.trim();
  expect(token).toMatch(/^cr_/);
  const ok = await request.get("/api/autofill/profile", { headers: { authorization: `Bearer ${token}`, cookie: "" } });
  expect(ok.status()).toBe(200);
  const body = await ok.json();
  expect(body.profile.notice_period).toBe(notice);
  expect(body.profile.resume_facts).toBeUndefined();
  expect((await request.get("/api/autofill/profile", { headers: { authorization: "Bearer cr_wrong", cookie: "" } })).status()).toBe(401);
});

test("W9b several extensions at once: each browser has its own token, revoking one leaves the others working", async ({ page, request }) => {
  await login(page);
  await page.goto("/settings");
  const make = async (name: string) => {
    await page.getByTestId("token-name").fill(name);
    await page.getByTestId("token-btn").click();
    await expect(page.getByTestId("token-list")).toContainText(name);
    const t = (await page.getByTestId("new-token").textContent())!.trim();
    expect(t).toMatch(/^cr_/);
    return t;
  };
  const stamp = Date.now() % 100000;
  const laptop = await make(`Laptop ${stamp}`);
  const second = await make(`Second browser ${stamp}`);
  expect(second).not.toBe(laptop);
  const call = (t: string) => request.get("/api/autofill/profile", { headers: { authorization: `Bearer ${t}`, cookie: "" } });
  expect((await call(laptop)).status()).toBe(200);
  expect((await call(second)).status()).toBe(200);
  const row = page.getByTestId("token-row").filter({ hasText: `Laptop ${stamp}` });
  page.once("dialog", (d) => d.accept());
  await row.getByTestId("token-revoke").click();
  await expect(row).toHaveCount(0);
  expect((await call(laptop)).status()).toBe(401);
  expect((await call(second)).status()).toBe(200);
  const r = await page.request.get("/api/settings");
  expect(JSON.stringify(await r.json())).not.toMatch(/"hash"/);
});

test("W10 Do Not Claim check and key encryption", async () => {
  const { dncViolations } = await import("../src/lib/dnc");
  expect(dncViolations("I built REST APIs in Node.js and Java services", "Tell us about your backend work")).toContain("java");
  expect(dncViolations("I haven't used Kubernetes in production, but I deployed with Docker Compose", "Do you know Kubernetes?")).toEqual([]);
  expect(dncViolations("I use JavaScript and TypeScript daily", "Which languages?")).toEqual([]);
  process.env.SESSION_SECRET ||= "unit-test-secret";
  const { encrypt, decrypt } = await import("../src/lib/crypto-box");
  const blob = encrypt("sk-test-123456");
  expect(blob).not.toContain("sk-test");
  expect(decrypt(blob)).toBe("sk-test-123456");
});

test("W11 a job's Answers tab writes and saves an answer with the configured AI", async ({ page }) => {
  test.skip(!process.env.GEMINI_API_KEY, "needs GEMINI_API_KEY");
  test.setTimeout(120_000);
  await login(page);
  await page.goto("/");
  await page.getByText("Bain & Company").first().click();
  await page.getByRole("tab", { name: /Answers/ }).click();
  await page.getByTestId("answer-question").fill("Why do you want to join Bain & Company in this role?");
  await page.getByTestId("answer-ask").click();
  const saved = page.getByTestId("saved-answer").first();
  await expect(saved).toBeVisible({ timeout: 90_000 });
  const text = (await saved.textContent()) ?? "";
  expect(text.length).toBeGreaterThan(80);
  expect(text).not.toMatch(/\b(Java(?!Script)|Python|Kubernetes|Redux)\b/);
});

test("W12 dark / light / system theme toggles and survives a reload", async ({ page }) => {
  await login(page);
  const html = page.locator("html");
  const toggle = page.getByTestId("theme-toggle");
  const clickTo = async (want: RegExp) => { for (let i = 0; i < 3 && !want.test((await toggle.getAttribute("aria-label")) ?? ""); i++) await toggle.click(); };
  await clickTo(/Theme: dark/);
  await expect(html).toHaveClass(/\bdark\b/);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(11, 17, 32)");
  await page.reload();
  await expect(html).toHaveClass(/\bdark\b/);
  await clickTo(/Theme: light/);
  await expect(html).not.toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(html).not.toHaveClass(/\bdark\b/);
});

test("W13 queues are ordered by best fit and paged 25 at a time", async ({ page }) => {
  await login(page);
  const { fitScore } = await import("../src/lib/fit");
  // make sure there is a second page: add 6 throwaway jobs to the test schema, archived again at the end
  const extra: string[] = await page.evaluate(async () => {
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await fetch("/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: `https://example.org/w13/${Date.now()}-${i}`, company: `W13 Fixture ${i}`, title: "Frontend Developer", experience: `${i} yrs` }) });
      const j = await r.json(); if (j.id) ids.push(j.id);
    }
    return ids;
  });
  expect(extra.length).toBe(6);
  await page.reload();
  const jobs = await page.evaluate(async () => (await fetch("/api/jobs", { cache: "no-store" })).json());
  const active = jobs.filter((j: { archived: boolean; stage: string }) => !j.archived && !["rejected", "ghosted", "offer"].includes(j.stage));
  const rows = page.getByTestId("jobs-table").getByTestId("job-row");
  await expect(rows.first()).toBeVisible();
  const firstId = await rows.first().getAttribute("data-job-id");
  const best = Math.max(...active.map(fitScore));
  expect(fitScore(active.find((j: { id: string }) => j.id === firstId))).toBe(best);
  // scores on the page never increase going down
  const ids = await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-job-id")));
  const scores = ids.map((id) => fitScore(active.find((j: { id: string }) => j.id === id)));
  for (let i = 1; i < scores.length; i++) expect(scores[i]).toBeLessThanOrEqual(scores[i - 1]);
  if (active.length > 25) {
    await expect(rows).toHaveCount(25);
    await expect(page.getByTestId("result-count")).toHaveText(`1–25 of ${active.length}`);
    await page.getByTestId("page-next").click();
    await expect(rows).toHaveCount(Math.min(25, active.length - 25));
    await expect(page.getByTestId("result-count")).toHaveText(`26–${Math.min(50, active.length)} of ${active.length}`);
    await page.getByRole("tab", { name: /Ready to apply/ }).first().click().catch(() => {});
    await expect(page.getByTestId("result-count")).toHaveText(/^1–/);   // a new filter starts again on page 1
  } else {
    throw new Error(`expected more than 25 active jobs, got ${active.length}`);
  }
  await page.evaluate(async (ids) => { for (const id of ids) await fetch(`/api/jobs/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ archived: true }) }); }, extra);
});

test("W14 phone screen: no page is wider than the phone, stats strip on Home and Board", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await login(page);
  for (const path of ["/", "/board", "/inbox", "/settings"]) {
    await page.goto(path); await page.waitForLoadState("networkidle");
    const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(sw, `${path} is ${sw}px wide on a ${iw}px phone`).toBeLessThanOrEqual(iw + 1);
    if (path === "/" || path === "/board") {
      await expect(page.getByTestId("stats")).toBeVisible();
      const box = await page.getByTestId("stat-ready").boundingBox();
      expect(box!.height).toBeLessThan(70);          // compact
      expect(box!.y).toBeLessThan(140);              // at the top, under the header
    }
  }
  // Board strip jumps to the matching Home queue
  await page.goto("/board");
  await page.getByTestId("stat-ready").click();
  await expect(page).toHaveURL(/\/\?view=ready/);
  await expect(page.getByTestId("views").getByRole("tab", { name: /Ready to apply/ })).toHaveAttribute("aria-selected", "true");
  await ctx.close();
});

test("application profile edits survive reload and reach the extension without resume facts", async ({ page }) => {
  await login(page);
  await page.goto("/settings");
  await page.getByTestId("p-honorific").selectOption("Mr.");
  await page.getByTestId("p-unlabeled_address").selectOption("permanent");
  await page.getByText("Extension management · skill aliases", { exact: true }).click();
  await page.getByTestId("p-skill_aliases").fill("React | ReactJS | React.js");
  await page.getByText("Permanent / home address", { exact: true }).click();
  await page.getByTestId("p-permanent_address-city").fill("Example Home City");
  await page.getByTestId("p-permanent_address-postal_code").fill("123456");
  await page.getByText(/Education history ·/).click();
  await page.getByRole("button", { name: "Add education" }).click();
  await page.getByTestId("p-education-0-institution").fill("Example College");
  await page.getByTestId("p-education-0-qualification").fill("B.Tech");
  await page.getByTestId("p-education-0-start_date").fill("2022-08-11");
  await page.getByTestId("p-education-0-end_date").fill("2026-06-14");
  await page.getByText("Skills, industries and specializations", { exact: true }).click();
  await page.getByTestId("p-skills").fill("React\nTypeScript\nReact");
  await page.getByTestId("profile-save").click();
  await expect(page.getByText("Details saved")).toBeVisible();
  await page.reload();
  await page.getByText("Permanent / home address", { exact: true }).click();
  await expect(page.getByTestId("p-permanent_address-city")).toHaveValue("Example Home City");
  const resp = await page.request.get("/api/autofill/profile");
  expect(resp.ok()).toBeTruthy();
  const { profile } = await resp.json();
  expect(profile.current_address.city).toBe("");
  expect(profile.permanent_address.postal_code).toBe("123456");
  expect(profile.education_history[0].institution).toBe("Example College");
  expect(profile.education_history[0].start_date).toBe("2022-08-11");
  expect(profile.education_history[0].end_date).toBe("2026-06-14");
  expect(profile.skills).toEqual(["React", "TypeScript"]);
  expect(profile.honorific).toBe("Mr.");
  expect(profile.unlabeled_address).toBe("permanent");
  expect(profile.skill_aliases).toEqual(["React | ReactJS | React.js"]);
  expect(profile.resume_facts).toBeUndefined();
});
