import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("Gmail is read only when you press Check Gmail: never on page load, refresh, Inbox navigation or opening the Inbox; a started check finishes in the background", async ({ page }) => {
  test.skip(Boolean(process.env.BASE_URL), "Intercepts /api/emails/sync on the local test server only");
  let syncCalls = 0;
  let releaseDelayedSync: (() => void) | null = null;
  let delayedCompleted = false;

  await page.route("**/api/emails/sync", async (route) => {
    syncCalls += 1;
    // Simulate a slow Gmail check while you navigate away to /board.
    await new Promise<void>((resolve) => { releaseDelayedSync = resolve; });
    delayedCompleted = true;
    await route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ scanned: 12, inserted: 1, matched: 1, changed: 0, filled: 0, pending: 0, lastSync: new Date().toISOString() }) });
  });

  // 1. Logging in, loading and refreshing the dashboard never read Gmail.
  await login(page);
  await page.reload();
  await page.waitForTimeout(1500);
  expect(syncCalls).toBe(0);

  // 2. Clicking Inbox in the menu and opening the Inbox page never read Gmail either.
  await page.getByRole("link", { name: "Inbox" }).click();
  await expect(page).toHaveURL(/\/inbox/);
  await page.reload();
  await page.waitForTimeout(1500);
  expect(syncCalls).toBe(0);

  // 3. Pressing Check Gmail starts exactly one check, and navigating away to Board does not cancel it.
  await page.getByTestId("inbox-check").click();
  await expect.poll(() => syncCalls).toBe(1);
  await expect(page.getByTestId("inbox-check")).toContainText("Checking Gmail…");
  await page.getByRole("link", { name: "Board" }).click();
  await expect(page).toHaveURL(/\/board/);
  expect(releaseDelayedSync).not.toBeNull();
  releaseDelayedSync!();
  await expect.poll(() => delayedCompleted).toBe(true);
  expect(syncCalls).toBe(1);
});
