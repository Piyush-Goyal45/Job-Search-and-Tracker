import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("To verify queue highlights jobs, explains what to verify, and moves cleanly to Ready", async ({ page }) => {
  test.skip(Boolean(process.env.BASE_URL), "Mutates jobs on the isolated test database only");
  await login(page);
  const stamp = Date.now();
  const created = await page.request.post("/api/jobs", {
    data: {
      url: `https://example.org/verify-test/${stamp}`,
      company: "VerifyCheck Labs",
      title: "Full Stack Developer [Verify open] [Verify: no stack]",
    },
  });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json();
  const moved = await page.request.patch(`/api/jobs/${id}`, { data: { stage: "verify" } });
  expect(moved.ok()).toBeTruthy();

  await page.goto("/");
  await expect(page.getByTestId("stat-verify-value")).toHaveText("1");
  await expect(page.getByTestId("attention-verify")).toContainText("1 job to verify");
  // Scraped-day filter only appears in the To verify view.
  await expect(page.getByTestId("verify-day-filter")).toHaveCount(0);

  await page.getByTestId("stat-verify").click();
  await expect(page.getByTestId("verify-banner")).toBeVisible();
  await expect(page.getByTestId("verify-day-filter")).toBeVisible();
  const row = page.locator('[data-testid="job-row"][data-company="VerifyCheck Labs"]');
  await expect(row).toBeVisible();
  await expect(row.getByTestId("verify-reason")).toHaveText(["Check if still open", "Check tech stack"]);

  // Day filter narrows To verify by scraped day (Today / Yesterday / All days).
  await page.getByTestId("verify-day-today").click();
  await expect(row).toBeVisible();
  await page.getByTestId("verify-day-yesterday").click();
  await expect(page.getByTestId("empty")).toBeVisible();
  await page.getByTestId("verify-day-all-days").click();
  await expect(row).toBeVisible();

  // Drawer shows resume banner and "What to verify" box at top of Overview
  await row.click();
  await expect(page.getByTestId("drawer-resume-banner")).toContainText("No resume attached");
  await expect(page.getByTestId("drawer-verify-box")).toContainText("Check if still open");
  await expect(page.getByTestId("drawer-verify-box")).toContainText("Check tech stack");
  await page.getByTestId("drawer-close").click();

  // A seeded Ready job shows "Use original resume" + PDF download at top of Overview.
  // (Picked from the API: earlier specs, e.g. the extension's Mark applied, move individual seeded jobs.)
  const all = (await (await page.request.get("/api/jobs")).json()) as { company: string; stage: string; archived: boolean; resumes: { filename: string }[] }[];
  const readyJob = all.find((j) => j.stage === "ready" && !j.archived && j.resumes[0]?.filename === "vishal_sharma_resume.pdf")!;
  expect(readyJob).toBeTruthy();
  await page.getByTestId("stat-ready").click();
  await page.getByTestId("search").fill(readyJob.company);
  await page.locator(`[data-testid="job-row"][data-company="${readyJob.company}"]`).first().click();
  await expect(page.getByTestId("drawer-resume-banner")).toContainText("Use original resume");
  await expect(page.getByTestId("drawer-resume-banner")).toContainText("vishal_sharma_resume.pdf");
  await page.getByTestId("drawer-close").click();

  // Stage guide explains To verify
  await page.getByRole("button", { name: "Stage guide" }).click();
  await expect(page.getByText("A promising lead with one named check left")).toBeVisible();
  await page.keyboard.press("Escape");

  // Board shows highlighted To verify column with reasons and a To-verify-only scraped-day filter
  await page.goto("/board");
  const verifyCol = page.getByTestId("col-verify");
  await expect(verifyCol).toBeVisible();
  const card = verifyCol.locator('[data-testid="board-card"][data-company="VerifyCheck Labs"]');
  await expect(card).toBeVisible();
  await expect(card.getByTestId("verify-reason")).toHaveText(["Check if still open", "Check tech stack"]);

  // Scraped-day filter renders only inside the To verify column, never in other columns
  await expect(page.getByTestId("board-verify-day-filter")).toHaveCount(1);
  await expect(verifyCol.getByTestId("board-verify-day")).toBeVisible();
  const readyBefore = await page.getByTestId("col-count-ready").textContent();
  const daySelect = verifyCol.getByTestId("board-verify-day");
  const optionValues = await daySelect.locator("option").evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
  // optionValues: ["all", today, yesterday, ...]
  expect(optionValues.length).toBeGreaterThanOrEqual(3);
  await daySelect.selectOption(optionValues[1]); // Today
  await expect(card).toBeVisible();
  await expect(page.getByTestId("col-count-verify")).toHaveText("1");
  await expect(page.getByTestId("col-count-ready")).toHaveText(readyBefore!);

  await daySelect.selectOption(optionValues[2]); // Yesterday
  await expect(card).toHaveCount(0);
  await expect(verifyCol.getByTestId("board-verify-empty")).toBeVisible();
  await expect(page.getByTestId("col-count-verify")).toHaveText("0");
  await expect(page.getByTestId("col-count-ready")).toHaveText(readyBefore!);

  await daySelect.selectOption("all");
  await expect(card).toBeVisible();
  await expect(page.getByTestId("col-count-verify")).toHaveText("1");

  // Move to Ready from Home and verify count drops to 0
  await page.goto("/?view=verify");
  await row.getByTestId("stage-select").selectOption("ready");
  await expect(page.getByTestId("stat-verify-value")).toHaveText("0");
});

test("Settings lets you select dot computer Antigravity and pick an Antigravity model", async ({ page }) => {
  test.skip(Boolean(process.env.BASE_URL), "Mutates settings on the isolated test database only");
  await login(page);
  await page.goto("/settings");
  const provider = page.getByTestId("ai-provider");
  const model = page.getByTestId("ai-model");
  await provider.selectOption("dot-antigravity");
  await expect(model.locator("option[value='gemini-4-neon-medium']")).toHaveCount(1);
  await expect(model.locator("option[value='claude-sonnet-5-5-medium']")).toHaveCount(1);
  await model.selectOption("gemini-4-neon-medium");
  await page.getByTestId("ai-save").click();
  await expect(page.getByText(/Saved:.*dot computer · Antigravity · gemini-4-neon-medium/)).toBeVisible();

  await page.reload();
  await expect(page.getByTestId("ai-provider")).toHaveValue("dot-antigravity");
  await expect(page.getByTestId("ai-model")).toHaveValue("gemini-4-neon-medium");
});
