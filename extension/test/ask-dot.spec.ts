/* eslint-disable @typescript-eslint/no-explicit-any -- harness exposes browser-only test hooks */
import { test, expect } from "@playwright/test";
import { startExtension, questions } from "./harness";

test.beforeEach(async ({ page }) => {
  await page.route("https://careers.ask-dot.example/apply", (route) => route.fulfill({ contentType: "text/html",
    body: `<form><label for="why">What interests you about working for this company?</label><textarea id="why" maxlength="140"></textarea>
      <label for="code">Verification code</label><input id="code" required>
      <label for="email">Email</label><input id="email" type="email"></form>` }));
  await page.goto("https://careers.ask-dot.example/apply");
});

test("a missing automatic answer has a visible one-question Ask dot retry beside the field", async ({ page }) => {
  await startExtension(page, true);
  await expect.poll(() => questions(page)).toHaveLength(1);
  await page.evaluate(() => {
    (window as any).__answerOverride = (msg: any) => msg.manual
      ? { answers: [{ id: msg.questions[0].id, answer: "Your team builds software that improves real workflows, which is how I like to work." }] }
      : { answers: [] };
    (window as any).__releaseAnswer();
  });
  const panel = page.locator("#dot-apply-panel-host");
  const row = panel.locator(".row").filter({ hasText: "What interests you" });
  await expect(row).toContainText("No usable answer");
  await expect(row.getByRole("button", { name: "Ask dot" })).toBeVisible();
  await expect(panel.locator(".row").filter({ hasText: "Verification code" }).getByRole("button", { name: "Ask dot" })).toHaveCount(0);
  await page.locator("#why").focus();
  const inline = page.locator("#dot-ask-marker").getByRole("button", { name: "Ask dot" });
  await expect(inline).toBeVisible();
  await inline.click();
  await expect(page.locator("#why")).toHaveValue(/improves real workflows/);
  await expect(row).toContainText("AI answer");
  await expect.poll(() => questions(page)).toHaveLength(2);
  expect((await questions(page))[1]).toMatchObject({ max_length: 140 });
});

test("keeps a user's draft during a manual request and shows both the error and a usable draft", async ({ page }) => {
  await startExtension(page, true);
  await expect.poll(() => questions(page)).toHaveLength(1);
  await page.evaluate(() => {
    (window as any).__answerOverride = () => ({ error: "Provider did not respond. Try again." });
    (window as any).__releaseAnswer();
  });
  const row = page.locator("#dot-apply-panel-host").locator(".row").filter({ hasText: "What interests you" });
  await expect(row).toContainText("Provider did not respond");
  await page.evaluate(() => {
    const w = window as any;
    w.__answerGate = new Promise<void>((resolve) => { w.__releaseAnswer = resolve; });
    w.__answerOverride = (msg: any) => ({ answers: [{ id: msg.questions[0].id, answer: "My AI draft." }] });
  });
  await row.getByRole("button", { name: "Ask dot" }).click();
  await expect(row.getByRole("button", { name: "Asking dot…" })).toBeDisabled();
  await page.locator("#why").fill("My own answer.");
  await page.evaluate(() => (window as any).__releaseAnswer());
  await expect(row).toContainText("Existing value kept");
  await expect(row.locator(".val")).toHaveText("My AI draft.");
  await expect(page.locator("#why")).toHaveValue("My own answer.");
});
