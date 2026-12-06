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
  await expect(page.getByTestId("ai-provider").locator("option")).toHaveCount(4);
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
