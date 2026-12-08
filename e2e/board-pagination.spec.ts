import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("Board pages cards and navigates the single horizontal stage row", async ({ page }) => {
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
  expect(await board.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const stageNav = page.getByRole("navigation", { name: "Board stage pages" });
  await expect(stageNav.getByText("Stages · 1 of 11")).toBeVisible();
  await stageNav.getByRole("button", { name: "Next stage page" }).click();
  await expect(stageNav.getByText("Stages · 2 of 11")).toBeVisible();
  expect(await board.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await stageNav.getByRole("button", { name: "Previous stage page" }).click();
  await expect(stageNav.getByText("Stages · 1 of 11")).toBeVisible();
  await page.getByLabel("Jump to stage").selectOption("ready");
  await expect(page.getByRole("heading", { name: "Ready to apply" })).toBeFocused();
  await expect(stageNav.getByText("Stages · 4 of 11")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(stageNav.getByText(/of 3$/)).toBeVisible();
  expect(await board.locator("[data-board-stage]").evaluateAll((columns) =>
    new Set(columns.map((column) => column.getBoundingClientRect().top)).size)).toBe(1);
  // Queue card list shows all 25 cards vertically on the page with no inner vertical scrollbar.
  const cardList = saved.getByTestId("col-cards-saved");
  const listScroll = await cardList.evaluate((el) => ({
    overflowY: getComputedStyle(el).overflowY,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }));
  expect(listScroll.overflowY).not.toBe("auto");
  expect(listScroll.overflowY).not.toBe("scroll");
  expect(listScroll.scrollHeight).toBeLessThanOrEqual(listScroll.clientHeight + 2);
  await board.evaluate((el) => el.scrollTo({ left: 0 }));
  await expect(stageNav.getByText("Stages · 1 of 3")).toBeVisible();
  await stageNav.getByRole("button", { name: "Next stage page" }).click();
  await expect(stageNav.getByText("Stages · 2 of 3")).toBeVisible();
  await stageNav.getByRole("button", { name: "Next stage page" }).click();
  await expect(stageNav.getByText("Stages · 3 of 3")).toBeVisible();
  await expect(stageNav.getByRole("button", { name: "Next stage page" })).toBeDisabled();
});
