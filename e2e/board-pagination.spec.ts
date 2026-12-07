import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("Board pages cards by stage without horizontal overflow", async ({ page }) => {
  test.skip(Boolean(process.env.BASE_URL), "Creates jobs on the isolated test database only");
  await login(page);
  const stamp = Date.now();
  for (let start = 0; start < 26; start += 5) {
    const responses = await Promise.all(Array.from({ length: Math.min(5, 26 - start) }, (_, i) =>
      page.request.post("/api/jobs", { data: { url: `https://example.org/board/${stamp}/${start + i}`, company: "Board pagination fixture", title: `Frontend Developer ${start + i}` } })));
    for (const response of responses) expect(response.ok()).toBeTruthy();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/board");
  const board = page.getByTestId("board");
  const saved = board.getByTestId("col-saved");
  const nav = saved.getByRole("navigation", { name: "Saved card pages" });
  const cards = saved.getByTestId("board-card");
  const ready = board.getByTestId("col-ready").getByTestId("board-card");
  await expect(cards).toHaveCount(25);
  const firstPage = await cards.allTextContents();
  const readyCards = await ready.allTextContents();
  await expect(nav.getByRole("button", { name: "Previous Saved page" })).toBeDisabled();
  await nav.getByRole("button", { name: "Next Saved page" }).click();
  await expect(nav.getByText(/^26–/)).toBeVisible();
  const secondPage = await cards.allTextContents();
  expect(secondPage.length).toBeGreaterThan(0);
  expect(secondPage.length).toBeLessThanOrEqual(25);
  expect(secondPage.some((card) => firstPage.includes(card))).toBe(false);
  expect(await ready.allTextContents()).toEqual(readyCards);
  await nav.getByRole("button", { name: "Previous Saved page" }).click();
  await expect(nav.getByText(/^1–25/)).toBeVisible();
  expect(await cards.allTextContents()).toEqual(firstPage);
  expect(await board.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByLabel("Jump to stage").selectOption("ready");
  await expect(page.getByRole("heading", { name: "Ready to apply" })).toBeFocused();
});
