import { expect, test } from "@playwright/test";
import { login, row } from "./helpers";

test("W1 inbox: Needs action first, full Gmail-style reader, mark done, move and link", async ({ page }) => {
  test.setTimeout(90_000);
  await login(page);
  await expect(page.getByTestId("stat-mail-value")).toHaveText("2");   // unlinked action emails; receipts and noise don't count
  const fetched=page.waitForResponse((r)=>r.url().endsWith("/api/emails") && r.request().method()==="GET",{timeout:35_000});
  await page.getByTestId("stat-mail").click();
  await expect(page).toHaveURL(/\/inbox\?tab=action/);
  expect((await fetched).ok()).toBeTruthy();
  await expect(page.getByTestId("inbox-count-action")).toHaveText("2");
  const list=page.getByTestId("inbox-mail");
  await expect(list.filter({hasText:"Thank you for applying"})).toHaveCount(0);           // receipt is not in Needs action
  await expect(list.filter({hasText:"recruiters can"})).toHaveCount(0);                    // Naukri nudge is not either
  await expect(list.filter({hasText:"Next steps for your application"})).toContainText("Queued for review");
  await list.filter({hasText:"Online assessment for Software Engineer"}).click();
  const reader=page.getByTestId("inbox-reader");
  await expect(reader.getByTestId("reader-subject")).toHaveText("Online assessment for Software Engineer");
  await expect(reader.getByTestId("reader-from-name")).toHaveText("Priya Nair");
  await expect(reader.getByTestId("reader-from-addr")).toHaveText("<priya@acme-talent.example>");
  await expect(reader.getByTestId("reader-date")).toContainText(/ago\)/);
  await expect(reader.getByTestId("reader-summary")).toContainText("HackerRank online assessment");
  await expect(reader.getByTestId("reader-summary")).toContainText("Due: 10 Dec 2026, 11:59 PM IST");
  await expect(reader.getByTestId("reader-action-link")).toHaveAttribute("href","https://www.hackerrank.com/test/acme-sde");
  await reader.getByTestId("reader-details-toggle").click();
  await expect(reader.getByTestId("reader-details")).toContainText("hiring@acme-talent.example");
  await expect(reader.getByTestId("reader-details")).toContainText("candidate@example.com");
  const frame=page.frameLocator("[data-testid=reader-frame]");
  await expect(frame.getByText("Please complete the")).toBeVisible();
  await expect(frame.locator("body")).not.toContainText("hacked");                          // email scripts never run
  await expect(frame.getByRole("link",{name:"Start the test"})).toHaveAttribute("href","https://www.hackerrank.com/test/acme-sde");
  await expect(reader.getByTestId("reader-attachments")).toContainText("Assessment_Guide.pdf");
  await expect(reader.getByTestId("open-in-gmail")).toHaveAttribute("href",/^https:\/\/mail\.google\.com\/mail\/.*#all\/[0-9a-f]+$/);
  // Link it to a job, then mark it done: it leaves Needs action and shows in Done.
  const select=reader.getByTestId("reader-link-job");
  const value=await select.locator("option").filter({hasText:"Bain & Company"}).first().getAttribute("value");
  await select.selectOption(value!);
  await expect(reader.getByRole("button",{name:/Bain & Company/})).toBeVisible();
  await reader.getByTestId("reader-done").click();
  await expect(page.getByTestId("inbox-count-action")).toHaveText("1");
  await page.getByTestId("inbox-tab-done").click();
  await list.filter({hasText:"Online assessment for Software Engineer"}).click();
  await page.getByTestId("inbox-reader").getByTestId("reader-undo").click();
  await expect(page.getByTestId("inbox-count-action")).toHaveText("2");
  // Correcting the sort by hand: move the pending one to Receipts.
  await page.getByTestId("inbox-tab-action").click();
  await list.filter({hasText:"Next steps for your application"}).click();
  await page.getByTestId("inbox-reader").getByTestId("reader-category").selectOption("receipt");
  await expect(page.getByTestId("inbox-count-action")).toHaveText("1");
  await page.getByTestId("inbox-tab-receipt").click();
  await expect(list.filter({hasText:"Next steps for your application"})).toBeVisible();
  await page.getByTestId("inbox-tab-noise").click();
  await expect(list.filter({hasText:"recruiters can"})).toBeVisible();
  await page.getByTestId("inbox-tab-update").click();
  await expect(list.filter({hasText:"Update on your application"})).toBeVisible();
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
  expect(identify("notifications@example.com", "Your next step", "Please complete your online assessment", companies, jobs)).not.toBeNull();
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

test("W7 inbox sections, search and Gmail links", async ({ page }) => {
  await login(page);
  await page.goto("/inbox");
  for (const k of ["action","update","receipt","done","noise","all"]) await expect(page.getByTestId(`inbox-tab-${k}`)).toBeVisible();
  await page.getByTestId("inbox-tab-all").click();
  await expect(page).toHaveURL(/tab=all/);
  await expect(page.getByTestId("inbox-mail").filter({hasText:"recruiters can"})).toHaveCount(0);   // noise stays out of All mail
  await page.getByTestId("inbox-search").fill("Bain Talent");
  await expect(page.getByTestId("inbox-mail")).toHaveCount(1);
  const { gmailLink }=await import("../src/lib/gmail-link");
  expect(gmailLink("1883819641861999800","me@example.com")).toBe("https://mail.google.com/mail/?authuser=me%40example.com#all/" + BigInt("1883819641861999800").toString(16));
  expect(gmailLink("not-an-id")).toBeNull();
});

test("W7b triage rules: receipts and platform nudges never need action, real requests always reach it", async () => {
  const { triage }=await import("../src/lib/gmail-rules");
  const t=(f:string,s:string,b="")=>triage(f,s,b);
  expect(t("jobs-noreply@linkedin.com","Vishal, your application was sent to Postman")).toEqual({category:"receipt",certain:true});
  expect(t("indeedapply@indeed.com","Indeed Application: Web Developer")).toEqual({category:"receipt",certain:true});
  expect(t("resumenc@naukri.com","Vishal, recruiters can’t see you!!")).toEqual({category:"noise",certain:true});
  expect(t("team@mercor.com","Your profile is live — Full-Stack Engineer Talent Network")).toEqual({category:"noise",certain:true});
  expect(t("reviews@ambitionbox.com","⭐ Reviews & Salaries of Infinite Computer Solutions")).toEqual({category:"noise",certain:true});
  // A receipt that also asks him to take a test goes to the AI and stays visible meanwhile.
  expect(t("noreply@acme.com","Thank you for applying","Next, please complete the online assessment on HackerRank within 3 days.")).toEqual({category:"action",certain:false});
  expect(t("priya@acme.com","Interview invitation: SDE-1","We'd like to invite you to a technical interview.")).toEqual({category:"action",certain:false});
  expect(t("no-reply@outlier.ai","Time for your skills assessment!")).toEqual({category:"action",certain:false});
  // A platform email whose subject mentions an interview is never hidden.
  expect(t("resumenc@naukri.com","Interview scheduled with Acme")).toEqual({category:"action",certain:false});
  expect(t("resumenc@naukri.com","Your profile is live","Please complete your online assessment on HackerRank.")).toEqual({category:"action",certain:false});
  expect(t("talent@acme.com","Your application","Unfortunately we will not be moving forward.").category).toBe("update");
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
  await expect(page.getByTestId("ai-provider").locator("option")).toHaveCount(7);
  await expect(page.getByTestId("ai-provider").locator("option").first()).toHaveText("dot computer · Claude");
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
  test.skip(!process.env.GEMINI_API_KEY && process.env.DOT_LIVE_TEST !== "1", "needs the dot worker (DOT_LIVE_TEST=1) or GEMINI_API_KEY");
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

test("W15 phone: inbox list then full email, never wider than the screen", async ({ browser }) => {
  const ctx=await browser.newContext({ viewport:{ width:390, height:844 } });
  const page=await ctx.newPage();
  await login(page);
  await page.goto("/inbox?tab=action");
  await page.getByTestId("inbox-mail").filter({hasText:"Online assessment for Software Engineer"}).click();
  await expect(page.getByTestId("inbox-reader")).toBeVisible();
  await expect(page.frameLocator("[data-testid=reader-frame]").getByText("Please complete the")).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button",{name:"Back to list"}).click();
  await expect(page.getByTestId("inbox-mail").first()).toBeVisible();
  await ctx.close();
});
