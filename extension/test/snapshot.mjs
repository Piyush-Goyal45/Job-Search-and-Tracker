// Saves fully rendered public application forms as test fixtures (read-only: never clicks submit).
import { chromium } from "playwright";
import fs from "node:fs";
const targets = JSON.parse(process.argv[2]);
const out = new URL("./fixtures/live/", import.meta.url).pathname;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1800 } });
for (const [name, url, clickText] of targets) {
  try {
    await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
    if (clickText) { const b = page.getByRole("button", { name: new RegExp(clickText, "i") }).or(page.getByRole("link", { name: new RegExp(clickText, "i") })).first(); if (await b.count()) { await b.click(); await page.waitForTimeout(3000); } }
    await page.waitForTimeout(2500);
    let html = await page.content();
    html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");   // static snapshot: scripts stripped
    fs.writeFileSync(out + name + ".html", `<!-- snapshot of ${url} on ${new Date().toISOString()} -->\n` + html);
    const n = await page.locator("input:not([type=hidden]), textarea, select").count();
    console.log(name, "saved", html.length, "fields", n);
  } catch (e) { console.log(name, "FAILED", e.message.slice(0, 120)); }
}
await browser.close();
