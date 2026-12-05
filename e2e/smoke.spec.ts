import { test, expect } from "@playwright/test";
import { login } from "./helpers";
// Read-only checks against the live deployment. Run: BASE_URL=https://… npx playwright test e2e/smoke.spec.ts
test.skip(!process.env.BASE_URL, "live smoke only");
test("S1 live: redirect, login, data, resume PDF, drawer, 401, logout", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await login(page);
  await expect(page.getByTestId("job-row")).toHaveCount(25);
  await expect(page.getByTestId("stat-ready-value")).toHaveText("7");
  const href = await page.getByTestId("resume-link").first().getAttribute("href");
  const pdf = await page.request.get(href!);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await page.getByTestId("job-row").first().click();
  await expect(page.getByTestId("drawer")).toBeVisible();
  await page.getByRole("tab", { name: "Timeline" }).click();
  await expect(page.getByTestId("timeline")).toContainText("Added");
  await page.getByTestId("drawer-close").click();
  await page.getByRole("link", { name: "Board" }).click();
  await expect(page.getByTestId("col-ready").getByTestId("board-card")).toHaveCount(7);
  expect((await request.get("/api/jobs", { headers: { cookie: "" } })).status()).toBe(401);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
});
