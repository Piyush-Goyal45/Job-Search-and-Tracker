import { expect, type Page } from "@playwright/test";
export const USER = process.env.E2E_USER || "vishal";
export const PASS = process.env.E2E_PASS || "vishal";
export async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(USER);
  await page.getByLabel("Password").fill(PASS);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("stats")).toBeVisible();
  await hydrated(page);
}
export async function hydrated(page: Page) {
  await expect(page.locator("[data-hydrated=\"1\"]")).toHaveCount(1);
}
export const row = (page: Page, company: RegExp | string) => page.getByTestId("job-row").filter({ has: page.getByText(company, { exact: false }) }).first();
