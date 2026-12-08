import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("Gmail sync triggers on page reload, Inbox header navigation, manual button, and finishes in background after leaving Inbox", async ({ page }) => {
  test.skip(Boolean(process.env.BASE_URL), "Intercepts /api/emails/sync on the local test server only");
  let syncCalls = 0;
  let releaseDelayedSync: (() => void) | null = null;
  let delayedCompleted = false;

  await page.route("**/api/emails/sync", async (route) => {
    syncCalls += 1;
    const callNum = syncCalls;
    if (callNum === 3) {
      // Simulate a slow Gmail check while the user navigates away to /board.
      await new Promise<void>((resolve) => { releaseDelayedSync = resolve; });
      delayedCompleted = true;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        scanned: 12,
        inserted: callNum,
        matched: 1,
        changed: 0,
        filled: 0,
        pending: 0,
        lastSync: new Date().toISOString(),
      }),
    });
  });

  await login(page);
  // 1. Initial load / reload triggers Gmail sync automatically.
  await expect.poll(() => syncCalls).toBe(1);

  // 2. Clicking the Inbox header option triggers a Gmail check.
  await page.getByRole("link", { name: "Inbox" }).click();
  await expect(page).toHaveURL(/\/inbox/);
  await expect.poll(() => syncCalls).toBe(2);
  await expect(page.getByRole("status")).toContainText("Checked 12 emails · 2 new");

  // 3. Clicking Check Gmail manually starts a sync, and navigating away to Board does NOT cancel it.
  await page.getByTestId("inbox-check").click();
  await expect.poll(() => syncCalls).toBe(3);
  await expect(page.getByTestId("inbox-check")).toContainText("Checking Gmail…");

  await page.getByRole("link", { name: "Board" }).click();
  await expect(page).toHaveURL(/\/board/);

  // Complete the in-flight sync while on /board — it finishes cleanly in the background.
  expect(releaseDelayedSync).not.toBeNull();
  releaseDelayedSync!();
  await expect.poll(() => delayedCompleted).toBe(true);
});
