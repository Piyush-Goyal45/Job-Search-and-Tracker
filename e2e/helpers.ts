import { expect, type Page } from "@playwright/test";
export async function login(page: Page) {
  const { E2E_USER, E2E_PASS } = process.env;
  if (!E2E_USER || !E2E_PASS) throw new Error("E2E_USER and E2E_PASS are required to sign in");
  await page.goto("/login");
  await page.getByLabel("Username").fill(E2E_USER);
  await page.getByLabel("Password").fill(E2E_PASS);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("stats")).toBeVisible();
  await hydrated(page);
}
export async function hydrated(page: Page) {
  await expect(page.locator("[data-hydrated=\"1\"]")).toHaveCount(1);
}
export const row = (page: Page, company: RegExp | string) => page.getByTestId("job-row").filter({ has: page.getByText(company, { exact: false }) }).first();
