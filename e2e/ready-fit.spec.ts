import { expect, test } from "@playwright/test";
import { byReadyFit } from "../src/lib/fit";
import { candidateYears, readyFitTier } from "../src/lib/ready-fit";
import { login } from "./helpers";

const exact = {
  title: "React / Node.js Full-Stack Developer", experience: "1–2 yrs", match_pct: 94,
  why_fit: "Covers: React, Node.js, MySQL", gaps: null,
};

test("Ready fit weights real eligibility ahead of priority, recency, and keyword score", () => {
  const years = candidateYears("About 1.5 years including internships (started in 2024)");
  expect(years).toBe(1.5);
  const matching = readyFitTier(exact, years);
  const stretch = readyFitTier({ ...exact, match_pct: 100, experience: "2+ yrs" }, years);
  expect(matching).toBeGreaterThan(stretch);
  const defaults = { posted_at: "2001-01-01", updated_at: "", applicants: null, resumes: [], referrals: [], easy_apply: false, salary_text: null };
  const first = { ...defaults, ...exact, id: "match", ready_fit_tier: matching, priority: 3 };
  const newer = { ...defaults, ...exact, id: "stretch", match_pct: 100, ready_fit_tier: stretch, priority: 1, posted_at: new Date().toISOString() };
  expect([newer, first].sort(byReadyFit).map((j) => j.id)).toEqual(["match", "stretch"]);
  expect(readyFitTier({ ...exact, experience: "0 yrs / fresher", jd_text: "Minimum 3 years of professional experience with React." }, years)).toBe(stretch);
  expect(readyFitTier({ ...exact, jd_text: "2 years of experience preferred. Founded 10 years ago." }, years)).toBe(matching);
  for (const overrides of [
    { gaps: "Required: Redux Toolkit" }, { experience: null }, { title: "React Native Developer" },
    { title: "[Stretch] Full-Stack Developer" }, { title: "Senior React Developer" },
    { jd_text: "1 year of experience, excluding internships." },
  ]) expect(readyFitTier({ ...exact, ...overrides }, years)).toBeLessThan(matching);
});

test("Home and Board put eligible Ready jobs ahead of high-priority stretches without removing either", async ({ page }) => {
  test.skip(!!process.env.BASE_URL, "Only add ranking fixtures to the isolated test app");
  await login(page);
  const ids: string[] = [];
  const add = async (company: string, experience: string, jd_text: string, priority: number) => {
    const res = await page.request.post("/api/jobs", { data: {
      company, title: "React / Node.js Full-Stack Developer", experience, jd_text,
      url: `https://example.org/ready-fit/${priority}`,
    } });
    expect(res.ok()).toBeTruthy();
    const { id } = await res.json();
    ids.push(id);
    expect((await page.request.patch(`/api/jobs/${id}`, { data: { priority, stage: "ready" } })).ok()).toBeTruthy();
    return id;
  };
  try {
    const stretch = await add("Fit ranking stretch", "0 yrs / fresher", "Required: 2+ years of React experience.", 1);
    const match = await add("Fit ranking match", "1–2 yrs", "Build applications with React and Node.js.", 3);
    await page.goto("/?view=ready");
    const rows = page.getByTestId("job-row");
    await expect(rows.filter({ hasText: "Fit ranking match" })).toBeVisible();
    await expect(rows.filter({ hasText: "Fit ranking stretch" })).toBeVisible();
    const orderedIds = await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-job-id")));
    expect(orderedIds.indexOf(match)).toBeLessThan(orderedIds.indexOf(stretch));
    const edited = await page.request.patch(`/api/jobs/${stretch}`, { data: { jd_text: "Build applications with React." } });
    expect(edited.ok()).toBeTruthy();
    expect((await edited.json()).ready_fit_tier).toBeGreaterThan(1);
    expect((await page.request.patch(`/api/jobs/${stretch}`, { data: { jd_text: "Required: 2+ years of React experience." } })).ok()).toBeTruthy();
    await page.goto("/board");
    const cards = page.getByTestId("col-ready").getByTestId("board-card");
    await expect(cards.filter({ hasText: "Fit ranking stretch" })).toBeAttached();
    await expect(cards.filter({ hasText: "Fit ranking match" })).toBeAttached();
    const companies = await cards.evaluateAll((els) => els.map((el) => el.getAttribute("data-company")));
    expect(companies.indexOf("Fit ranking match")).toBeLessThan(companies.indexOf("Fit ranking stretch"));
  } finally {
    for (const id of ids) await page.request.patch(`/api/jobs/${id}`, { data: { archived: true } });
  }
});
