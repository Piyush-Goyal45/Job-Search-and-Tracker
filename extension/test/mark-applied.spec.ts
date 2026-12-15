/* eslint-disable @typescript-eslint/no-explicit-any -- harness exposes browser-only test hooks */
import { test, expect } from "@playwright/test";
import { startExtension } from "./harness";

const JOB = "11111111-1111-4111-8111-111111111111";

test.beforeEach(async ({ page }) => {
  // Mark applied must never use Chrome's own pop-up ("www.site.com says"): any native dialog fails the test.
  page.on("dialog", (d) => { d.dismiss(); throw new Error(`native dialog shown: ${d.message()}`); });
  await page.route("https://careers.mark-applied.example/apply", (route) => route.fulfill({ contentType: "text/html",
    body: `<form><label for="email">Email</label><input id="email" type="email"></form>` }));
  await page.goto("https://careers.mark-applied.example/apply");
});

test("Mark applied asks inside the panel, and afterwards the panel keeps showing Applied", async ({ page }) => {
  await page.evaluate((id) => { (window as any).__session = { jobId: id, confident: true, matches: [{ id, company: "Zamp", title: "AI Engineer", platform: "LinkedIn", stage: "saved" }] }; }, JOB);
  await startExtension(page);
  const panel = page.locator("#dot-apply-panel-host");
  const btn = panel.locator("button.applied");
  await expect(panel.locator(".jobsel option:checked")).toHaveText("Zamp — AI Engineer (Saved)");
  await expect(btn).toHaveText("Mark applied");
  await expect(btn).toBeEnabled();

  // Cancel: nothing is sent to the dashboard
  await btn.click();
  await expect(panel.locator(".ask")).toContainText("Mark this job as Applied in your dashboard?");
  await panel.locator(".ask button.no").click();
  await expect(panel.locator(".ask")).toBeHidden();
  expect(await page.evaluate(() => (window as any).__applied)).toBeUndefined();

  // Yes: marked once, and the panel shows it for good (not just a 4-second message)
  await btn.click();
  await panel.locator(".ask button.yes").click();
  expect(await page.evaluate(() => (window as any).__applied)).toBe(JOB);
  await expect(panel.locator(".jobsel option:checked")).toHaveText("Zamp — AI Engineer (Applied)");
  await expect(panel.locator(".done")).toContainText("✓ Applied in your dashboard (applied ");
  await expect(btn).toHaveText("Applied ✓");
  await expect(btn).toBeDisabled();
  await page.waitForTimeout(4500);   // after the toast is gone
  await expect(panel.locator(".done")).toBeVisible();
});

test("a job already past Applied opens with its stage and date, and the button switched off", async ({ page }) => {
  await page.evaluate((id) => { (window as any).__session = { jobId: id, confident: true, matches: [{ id, company: "EXL", title: "GenAI Engineer", platform: "LinkedIn", stage: "interview", applied_at: "2026-12-03T10:00:00Z" }] }; }, JOB);
  await startExtension(page);
  const panel = page.locator("#dot-apply-panel-host");
  await expect(panel.locator(".jobsel option:checked")).toHaveText("EXL — GenAI Engineer (Interview)");
  await expect(panel.locator(".done")).toHaveText("✓ Interview in your dashboard (applied 3 Dec)");
  await expect(panel.locator("button.applied")).toBeDisabled();
});
