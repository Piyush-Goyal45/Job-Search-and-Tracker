import { test } from "@playwright/test";
import { login, row } from "./helpers";
test.skip(!process.env.SCREENS, "visual QA only");
test("screens", async ({ page, browser }) => {
  await page.goto("/login"); await page.screenshot({ path: "/tmp/scr/login.png" });
  await login(page); await page.screenshot({ path: "/tmp/scr/home.png", fullPage: false });
  await row(page, "Bain").getByTestId("referral-btn").click(); await page.waitForTimeout(400); await page.screenshot({ path: "/tmp/scr/referral.png" });
  await page.keyboard.press("Escape");
  await row(page, "Postman").click(); await page.waitForTimeout(500); await page.screenshot({ path: "/tmp/scr/drawer.png" });
  await page.getByTestId("drawer-close").click();
  await page.getByRole("link", { name: "Board" }).click(); await page.waitForTimeout(800); await page.screenshot({ path: "/tmp/scr/board.png" });
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const p2 = await m.newPage(); await login(p2); await p2.screenshot({ path: "/tmp/scr/mobile.png" });
});
