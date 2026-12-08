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
  const boardPager = page.getByTestId("board-pager");
  const cards = saved.getByTestId("board-card");
  await expect(cards).toHaveCount(20);
  // No per-column pagination inside queues
  await expect(saved.getByRole("navigation")).toHaveCount(0);
  const firstPage = await cards.allTextContents();
  await expect(boardPager.getByRole("button", { name: "Previous board page" })).toBeDisabled();
  await expect(boardPager).toContainText("Page 1 of 2");
  await boardPager.getByRole("button", { name: "Next board page" }).click();
  await expect(boardPager).toContainText("Page 2 of 2");
  const secondPage = await cards.allTextContents();
  expect(secondPage.length).toBeGreaterThan(0);
  expect(secondPage.length).toBeLessThanOrEqual(20);
  expect(secondPage.some((card) => firstPage.includes(card))).toBe(false);
  await boardPager.getByRole("button", { name: "Previous board page" }).click();
  await expect(boardPager).toContainText("Page 1 of 2");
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
  await page.getByLabel("Jump to stage").selectOption("saved");
  await expect(page.getByRole("heading", { name: "Saved" })).toBeFocused();
  await expect(stageNav.getByText("Stages · 6 of 11")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(stageNav.getByText(/of 3$/)).toBeVisible();
  const stageOrder = await board.locator("[data-board-stage] h2").allTextContents();
  expect(stageOrder.slice(0, 6)).toEqual(["Ready to apply", "Applied", "Couldn’t apply", "Tailoring", "To verify", "Saved"]);
  expect(await board.locator("[data-board-stage]").evaluateAll((columns) =>
    new Set(columns.map((column) => column.getBoundingClientRect().top)).size)).toBe(1);
  // Columns stretch to full height so short adjacent queues stay drop targets all the way down.
  const colHeights = await board.locator("[data-board-stage]").evaluateAll((columns) =>
    columns.map((c) => Math.round(c.getBoundingClientRect().height)));
  expect(Math.max(...colHeights) - Math.min(...colHeights)).toBeLessThanOrEqual(4);
  // Bounded 2D board viewport fills the exact remaining screen height with ZERO outer page scrollbar.
  for (const vp of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(vp);
    const geom = await board.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        overflowX: getComputedStyle(el).overflowX,
        overflowY: getComputedStyle(el).overflowY,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        bottom: r.bottom,
        right: r.right,
        winH: window.innerHeight,
        winW: window.innerWidth,
        docScrollH: document.documentElement.scrollHeight,
      };
    });
    expect(geom.overflowX).toBe("scroll");
    expect(geom.overflowY).toBe("scroll");
    expect(geom.scrollWidth).toBeGreaterThan(geom.clientWidth);
    expect(geom.scrollHeight).toBeGreaterThan(geom.clientHeight);
    expect(geom.docScrollH).toBeLessThanOrEqual(geom.winH + 1);
    expect(geom.bottom).toBeLessThanOrEqual(geom.winH + 1);
    expect(geom.right).toBeLessThanOrEqual(geom.winW + 1);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // Queue card list has no inner vertical scrollbar.
  const cardList = saved.getByTestId("col-cards-saved");
  const listScroll = await cardList.evaluate((el) => ({
    overflowY: getComputedStyle(el).overflowY,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }));
  expect(listScroll.overflowY).not.toBe("auto");
  expect(listScroll.overflowY).not.toBe("scroll");
  expect(listScroll.scrollHeight).toBeLessThanOrEqual(listScroll.clientHeight + 2);
  // Count badge stays high-contrast in dark mode (not white-on-white).
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  const badgeStyle = await board.getByTestId("col-count-ready").evaluate((el) => ({
    bg: getComputedStyle(el).backgroundColor,
    color: getComputedStyle(el).color,
  }));
  expect(badgeStyle.bg).not.toBe("rgb(255, 255, 255)");
  expect(badgeStyle.bg).not.toBe(badgeStyle.color);
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await board.evaluate((el) => el.scrollTo({ left: 0 }));
  await expect(stageNav.getByText("Stages · 1 of 3")).toBeVisible();
  await stageNav.getByRole("button", { name: "Next stage page" }).click();
  await expect(stageNav.getByText("Stages · 2 of 3")).toBeVisible();
  await stageNav.getByRole("button", { name: "Next stage page" }).click();
  await expect(stageNav.getByText("Stages · 3 of 3")).toBeVisible();
  await expect(stageNav.getByRole("button", { name: "Next stage page" })).toBeDisabled();
});
