/* eslint-disable @typescript-eslint/no-explicit-any -- test code reads untyped page globals (DotCore, __state, chrome stubs) */
/* Real application forms. (1) Saved snapshots: the field mapping must match the reviewed baseline in fixtures/live/expected.json
   (labels -> kind -> action), so a rule change can't silently put a value in the wrong field.
   (2) LIVE=1: the same forms opened on the real sites with their own JavaScript (react-select, Ashby/Lever widgets). The extension fills;
   nothing is submitted (the test never clicks anything and fails if the page navigates away). */
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { serve, startExtension, rows, questions, PROFILE } from "./harness";

const LIVE = path.join(__dirname, "fixtures/live");
const expected: Record<string, [string, string | null, string][]> = JSON.parse(fs.readFileSync(path.join(LIVE, "expected.json"), "utf8"));
const core = fs.readFileSync(path.join(__dirname, "../core.js"), "utf8");

for (const [file, want] of Object.entries(expected)) {
  test(`snapshot mapping: ${file}`, async ({ page }) => {
    await serve(page, path.join(LIVE, file), "example.com");
    await page.addScriptTag({ content: core });
    const got = await page.evaluate((profile) => (globalThis as any).DotCore.plan((globalThis as any).DotCore.scan(), profile, {})
      .filter((i: any) => i.status !== "skip").map((i: any) => [i.field.label.slice(0, 60), i.kind, i.status]), PROFILE);
    expect(got).toEqual(want);
  });
  test(`snapshot fill: ${file}`, async ({ page }) => {
    await serve(page, path.join(LIVE, file), "example.com");
    const snap = () => page.evaluate(() => [...document.querySelectorAll("input[type=text],input:not([type]),input[type=email],input[type=tel],textarea")].map((e: any) => [e.name || e.id, e.value]).filter(([, v]) => v));
    const before = new Set((await snap()).map(([n, v]: string[]) => n + "=" + v));
    await startExtension(page);
    const rs = await rows(page);
    // every text value the engine reports as filled is really in the page, and no profile value lands in an unrelated field
    const filled = rs.filter((r) => r.status === "filled" && r.kind && !/resume/.test(r.kind));
    for (const r of filled) expect(r.value, r.label).toBeTruthy();
    const pageValues = (await snap()).filter(([n, v]: string[]) => !before.has(n + "=" + v));
    const byLabel = new Set(rs.map((r) => r.value));
    for (const [n, v] of pageValues) expect(byLabel.has(v) || rs.some((r) => r.value && v.startsWith(r.value.slice(0, 20))), `${n}=${v} was not planned`).toBe(true);
    expect(rs.filter((r) => r.status === "pending")).toEqual([]);
  });
}

const SITES: [string, string][] = [
  ["greenhouse_gitlab", "https://job-boards.greenhouse.io/gitlab/jobs/8771512002"],
  ["greenhouse_razorpay", "https://job-boards.greenhouse.io/razorpaysoftwareprivatelimited/jobs/4754926005"],
  ["lever_cred", "https://jobs.lever.co/cred/af4cc539-ea8b-4405-8067-2d7d729c9759/apply"],
  ["ashby_ramp", "https://jobs.ashbyhq.com/ramp/34413f8d-26bf-4bbc-8ade-eb309a0e2245/application"],
  ["workable", "https://apply.workable.com/j/0B945F033E/apply"],
];
for (const [name, url] of SITES) {
  test(`live site: ${name}`, async ({ page }) => {
    test.skip(!process.env.LIVE, "set LIVE=1 to open the real sites");
    test.setTimeout(120_000);
    await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 }).catch(() => {});
    const r = await page.request.get(url).catch(() => null);
    test.skip(!r || r.status() >= 400, `posting closed (${r?.status()})`);
    await page.waitForTimeout(2000);
    const start = page.url();
    await startExtension(page);
    const rs = await rows(page);
    expect(page.url(), "the extension must not navigate/submit").toBe(start);
    console.log(`\n### ${name}\n` + rs.map((x) => `${x.status}\t${x.label.slice(0, 70)}\t${x.value.slice(0, 50)}`).join("\n"));
    const qs = await questions(page);
    console.log(`AI questions: ${qs.length}`);
    const bad = rs.filter((x) => x.status === "failed");
    expect(bad.map((x) => x.label)).toEqual([]);
    for (const k of ["first_name", "email", "phone"]) { const f = rs.find((x) => x.kind === k || (k === "first_name" && x.kind === "full_name")); if (f) expect(["filled", "existing", "corrected"]).toContain(f.status); }
  });
}
