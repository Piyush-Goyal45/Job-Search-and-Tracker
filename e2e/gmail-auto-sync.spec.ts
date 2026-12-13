import { expect, test } from "@playwright/test";
import postgres from "postgres";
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

test("Inbox distinguishes a stalled worker from queued mail and recovers after a failed poll", async ({ page }) => {
  test.skip(Boolean(process.env.BASE_URL), "Uses a seeded email and heartbeat in the isolated database");
  const schema = process.env.E2E_DB_SCHEMA || "test";
  if (!/^test[a-z0-9_]*$/.test(schema)) throw new Error("Explicit test schema required");
  const db = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, connection: { search_path: `${schema},pg_catalog` } });
  let failNext = false, failed = false;
  await page.route("**/api/emails/sync", (route) => route.fulfill({
    json: { scanned: 1, inserted: 0, matched: 0, changed: 0, filled: 0, pending: 1 },
  }));
  await page.route((url) => url.pathname === "/api/emails", async (route) => {
    if (!failNext) return route.continue();
    failNext = false;
    failed = true;
    await route.fulfill({ status: 503 });
  });
  try {
    await login(page);
    await page.goto("/inbox");
    const pending = page.getByTestId("inbox-pending");
    await expect(pending).toHaveText("1 awaiting review · dot is offline");
    const email = page.getByTestId("inbox-mail").filter({ hasText: "Next steps for your application" });
    await expect(email).toContainText("Queued for review");

    failNext = true;
    await db`insert into meta(key) values ('email_triage_heartbeat')`;
    await expect(pending).toHaveText("1 awaiting review");
    expect(failed).toBe(true);

    await db`update emails set triage_state='failed' where gmail_msgid='1883000000000000004'`;
    await expect(pending).toHaveCount(0);
    await expect(email).toContainText("Review manually");
    const markedRead = page.waitForResponse((r) => new URL(r.url()).pathname.startsWith("/api/emails/") && r.request().method() === "PATCH");
    await email.click();
    await expect(page.getByTestId("inbox-reader")).toContainText("Could you share your availability this week?");
    expect((await markedRead).ok()).toBe(true);
  } finally {
    await db`update emails set triage_state='pending', needs_review=true where gmail_msgid='1883000000000000004'`;
    await db`delete from meta where key='email_triage_heartbeat'`;
    await db.end();
  }
});
