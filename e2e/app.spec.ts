import { test, expect } from "@playwright/test";
import JSZip from "jszip";
import { hydrated, login, row } from "./helpers";



test("T1 unauthenticated visit redirects to login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("T2 wrong password shows an error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Username").fill(process.env.E2E_USER!);
  await page.getByLabel("Password").fill("nope");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Wrong username" })).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("T3 login loads home with stats and seeded jobs", async ({ page }) => {
  await login(page);
  await expect(page.getByTestId("job-row")).toHaveCount(25);
  await expect(page.getByTestId("stat-ready-value")).toHaveText("7");
  await expect(page.getByTestId("stat-due-value")).toHaveText("1");
  await expect(page.getByTestId("attention")).toContainText("Follow up Bain");
});

test("T4 search narrows rows", async ({ page }) => {
  await login(page);
  await page.getByTestId("search").fill("bain");
  await expect(page.getByTestId("job-row")).toHaveCount(1);
  await expect(page.getByTestId("job-row").first()).toContainText("Bain & Company");
});

test("T5 view filter = Ready to apply matches stat", async ({ page }) => {
  await login(page);
  await page.getByTestId("views").getByRole("tab", { name: /Ready to apply/ }).click();
  await expect(page.getByTestId("job-row")).toHaveCount(7);
});

test("T6 inline stage change persists and is logged", async ({ page }) => {
  await login(page);
  const r = row(page, "Cyfuture");
  await r.getByTestId("stage-select").selectOption("applied");
  await expect(page.getByRole("status").filter({ hasText: "Moved to Applied" })).toBeVisible();
  await page.reload();
  await hydrated(page);
  await page.getByTestId("search").fill("Cyfuture");
  await expect(row(page, "Cyfuture").getByTestId("stage-select")).toHaveValue("applied");
  // applying auto-sets a 7-day follow-up
  await expect(row(page, "Cyfuture").getByTestId("followup-input")).not.toHaveValue("");
  await row(page, "Cyfuture").click();
  await page.getByRole("tab", { name: "Timeline" }).click();
  await expect(page.getByTestId("timeline")).toContainText("Ready to apply → Applied");
});

test("T7 follow-up date inline persists and counts as due", async ({ page }) => {
  await login(page);
  const before = Number(await page.getByTestId("stat-due-value").innerText());
  const r = row(page, "LAPAK");
  const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  await r.getByTestId("followup-input").fill(today);
  await expect(page.getByRole("status").filter({ hasText: "Follow-up set" })).toBeVisible();
  await expect(page.getByTestId("stat-due-value")).toHaveText(String(before + 1));
  await page.reload();
  await hydrated(page);
  await expect(row(page, "LAPAK").getByTestId("followup-input")).toHaveValue(today);
});

test("T8 referral popover copies the message", async ({ page }) => {
  await login(page);
  const r = row(page, "Bain");
  await r.getByTestId("referral-btn").click();
  await expect(page.getByRole("dialog", { name: "Referral contacts" })).toContainText("Test Person");
  await page.getByTestId("copy-referral").click();
  await expect(page.getByRole("status").filter({ hasText: "Message copied" })).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain("Would you be open to referring me?");
});

test("T9 resume download returns a PDF", async ({ page }) => {
  await login(page);
  const href = await row(page, "Bain").getByTestId("resume-link").getAttribute("href");
  const res = await page.request.get(href!);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/pdf");
  const body = await res.body();
  expect(body.length).toBeGreaterThan(10_000);
  expect(body.subarray(0, 5).toString()).toBe("%PDF-");
});

test("T10 drawer notes save and appear in timeline", async ({ page }) => {
  await login(page);
  await row(page, "Postman").click();
  await expect(page.getByTestId("drawer")).toBeVisible();
  await page.getByTestId("notes").fill("Recruiter: Asha. Ask about team.");
  await page.getByTestId("save-notes").click();
  await expect(page.getByRole("status").filter({ hasText: "Notes saved" })).toBeVisible();
  await page.getByTestId("drawer-close").click();
  await page.reload();
  await hydrated(page);
  await row(page, "Postman").click();
  await expect(page.getByTestId("notes")).toHaveValue("Recruiter: Asha. Ask about team.");
  await page.getByRole("tab", { name: "Timeline" }).click();
  await expect(page.getByTestId("timeline")).toContainText("Edited notes");
});

test("T11 mark referral as sent", async ({ page }) => {
  await login(page);
  await row(page, "Bain").getByTestId("referral-btn").click();
  await page.getByTestId("mark-sent").click();
  await expect(page.getByRole("status").filter({ hasText: "Marked as sent to Test Person" })).toBeVisible();
  await page.reload();
  await hydrated(page);
  await row(page, "Bain").click();
  await page.getByRole("tab", { name: /Referrals/ }).click();
  await expect(page.getByTestId("referral-status")).toHaveValue("sent");
  await expect(page.getByTestId("referral-card")).toContainText("sent");
});

test("T12 add a new job from any platform", async ({ page }) => {
  await login(page);
  await page.getByTestId("add-job-btn").click();
  await page.getByLabel("Job link *").fill("https://www.naukri.com/job-listings-react-developer-acme-123456?src=jobsearch");
  await expect(page.getByText("Platform:")).toContainText("Naukri");
  await page.getByLabel("Company *").fill("Acme Labs");
  await page.getByLabel("Job title *").fill("React Developer");
  await page.getByLabel("Location").fill("Noida");
  await page.getByTestId("add-submit").click();
  await expect(page.getByRole("status").filter({ hasText: "Job added" })).toBeVisible();
  await expect(page.getByTestId("drawer")).toContainText("Acme Labs");
  await page.getByTestId("drawer-close").click();
  await expect(row(page, "Acme Labs")).toContainText("Naukri");
  await expect(row(page, "Acme Labs").getByTestId("stage-select")).toHaveValue("saved");
});

test("T13 duplicate URL is rejected", async ({ page }) => {
  await login(page);
  await page.getByTestId("add-job-btn").click();
  await page.getByLabel("Job link *").fill("https://www.naukri.com/job-listings-react-developer-acme-123456?utm_source=x");
  await page.getByLabel("Company *").fill("Acme Labs");
  await page.getByLabel("Job title *").fill("React Developer");
  await page.getByTestId("add-submit").click();
  await expect(page.getByTestId("add-error")).toContainText("Already tracked");
});

test("T14 archive hides, archived toggle shows, restore works", async ({ page }) => {
  await login(page);
  await row(page, "Acme Labs").click();
  await page.getByTestId("archive-btn").click();
  await expect(page.getByRole("status").filter({ hasText: "Archived" })).toBeVisible();
  await page.getByTestId("drawer-close").click();
  await page.getByTestId("views").getByRole("tab", { name: /All active/ }).click();
  await expect(page.getByTestId("job-row").filter({ hasText: "Acme Labs" })).toHaveCount(0);
  await page.getByTestId("archived-toggle").click();
  await expect(row(page, "Acme Labs")).toBeVisible();
  await row(page, "Acme Labs").click();
  await page.getByTestId("archive-btn").click();
  await expect(page.getByRole("status").filter({ hasText: "Restored" })).toBeVisible();
  await page.getByTestId("drawer-close").click();
  await page.getByTestId("archived-toggle").click();
  await expect(row(page, "Acme Labs")).toBeVisible();
});

test("T15 board drag and drop changes stage", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Board" }).click();
  await expect(page.getByTestId("board")).toBeVisible();
  await hydrated(page);
  const card = page.getByTestId("col-ready").getByTestId("board-card").filter({ hasText: "Patch Line" });
  const target = page.getByTestId("col-applied");
  const dt = await page.evaluateHandle(() => new DataTransfer());
  await card.dispatchEvent("dragstart", { dataTransfer: dt });
  await target.dispatchEvent("dragover", { dataTransfer: dt });
  await target.dispatchEvent("drop", { dataTransfer: dt });
  await expect(page.getByTestId("col-applied").getByTestId("board-card").filter({ hasText: "Patch Line" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Moved to Applied" })).toBeVisible();
  await page.reload();
  await hydrated(page);
  await expect(page.getByTestId("col-applied").getByTestId("board-card").filter({ hasText: "Patch Line" })).toBeVisible();
});

test("T16 export downloads a zip with CSVs and PDFs", async ({ page }) => {
  await login(page);
  const res = await page.request.get("/api/export");
  expect(res.status()).toBe(200);
  const zip = await JSZip.loadAsync(await res.body());
  const names = Object.keys(zip.files);
  expect(names).toContain("jobs.csv");
  expect(names).toContain("referrals.csv");
  expect(names.filter((n) => n.startsWith("resumes/") && n.endsWith(".pdf")).length).toBeGreaterThanOrEqual(7);
  const jobsCsv = await zip.file("jobs.csv")!.async("string");
  expect(jobsCsv.split("\n").length).toBeGreaterThanOrEqual(27);
});

test("T17 API without session returns 401", async ({ request }) => {
  const r = await request.get("/api/jobs", { headers: { cookie: "" } });
  expect(r.status()).toBe(401);
  const e = await request.get("/api/export", { headers: { cookie: "" } });
  expect(e.status()).toBe(401);
});

test("T18 logout clears the session", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

test("T19 mobile layout uses cards without horizontal overflow", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await login(page);
  await expect(page.getByTestId("jobs-cards")).toBeVisible();
  await expect(page.getByTestId("jobs-table")).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByTestId("job-card").first().click();
  await expect(page.getByTestId("drawer")).toBeVisible();
  await ctx.close();
});

test("login never submits credentials as a URL query before JavaScript is ready", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(new URL("/login", baseURL).href);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeDisabled();
    await expect(page.locator("form")).toHaveAttribute("method", "post");
  } finally { await context.close(); }
});
