/* eslint-disable @typescript-eslint/no-explicit-any -- reads the untyped DotCore page global */
/* "Save this job": reading the posting from the page. Runs core.js in a blank page; no network, no AI. */
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const core = fs.readFileSync(path.join(__dirname, "../core.js"), "utf8");
const read = (page: import("@playwright/test").Page) => page.evaluate(() => (window as any).DotCore.readJob());

test("reads the schema.org JobPosting most job sites embed (inside @graph, with HTML description and salary)", async ({ page }) => {
  const ld = { "@context": "https://schema.org", "@graph": [{ "@type": "WebPage", name: "x" }, {
    "@type": "JobPosting", title: "Associate Agentic AI Engineer", datePosted: "2026-12-01T10:00:00Z",
    hiringOrganization: { "@type": "Organization", name: "Sapiens" },
    jobLocation: [{ "@type": "Place", address: { addressLocality: "Bengaluru", addressRegion: "KA", addressCountry: "IN" } }],
    baseSalary: { currency: "INR", value: { minValue: 1200000, maxValue: 2000000, unitText: "YEAR" } },
    employmentType: ["FULL_TIME"],
    description: "<p>Build <b>LLM agents</b>.</p><ul><li>Python</li><li>RAG</li></ul>",
  }] };
  await page.setContent(`<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><h1>Other heading</h1></body></html>`);
  await page.addScriptTag({ content: core });
  const j = await read(page);
  expect(j).toMatchObject({ found: "structured", title: "Associate Agentic AI Engineer", company: "Sapiens", location: "Bengaluru, KA, IN",
    remote: false, posted: "2026-12-01", employment_type: "FULL_TIME" });
  expect(j.salary).toBe("INR 12,00,000 – 20,00,000 per year");
  expect(j.jd_text).toContain("Build LLM agents.");
  expect(j.jd_text).toContain("• Python");
  expect(j.jd_text).not.toContain("<");
});

test("remote postings: TELECOMMUTE and applicant location requirements are kept", async ({ page }) => {
  const ld = { "@type": "JobPosting", title: "AI Engineer", hiringOrganization: "Acme", jobLocationType: "TELECOMMUTE",
    applicantLocationRequirements: [{ "@type": "Country", name: "India" }, { "@type": "Country", name: "Singapore" }], description: "Remote role." };
  await page.setContent(`<script type="application/ld+json">${JSON.stringify(ld)}</script>`);
  await page.addScriptTag({ content: core });
  const j = await read(page);
  expect(j).toMatchObject({ found: "structured", company: "Acme", location: "Remote", remote: true, applicant_locations: ["India", "Singapore"] });
});

test("no structured data: falls back to the heading and the description block", async ({ page }) => {
  const desc = "We are hiring an engineer to build AI agents. ".repeat(12);
  await page.setContent(`<title>Jobs | Site</title><meta property="og:site_name" content="Initech Careers">
    <h1>Backend Engineer (Python)</h1><nav>Home Jobs About</nav><div class="job-description">${desc}</div>`);
  await page.addScriptTag({ content: core });
  const j = await read(page);
  expect(j).toMatchObject({ found: "page", title: "Backend Engineer (Python)", company: "Initech Careers" });
  expect(j.jd_text.startsWith("We are hiring")).toBe(true);
});

test("broken JSON-LD is ignored instead of breaking the page read", async ({ page }) => {
  await page.setContent(`<script type="application/ld+json">{not json</script><h1>Data Engineer</h1>`);
  await page.addScriptTag({ content: core });
  const j = await read(page);
  expect(j).toMatchObject({ found: "page", title: "Data Engineer", jd_text: "" });
});

test("salary fields in USD or per hour get the remote expectation, never rupees; empty remote pay is left for you", async ({ page }) => {
  await page.setContent("<p>x</p>");
  await page.addScriptTag({ content: core });
  const r = await page.evaluate(() => {
    const C = (window as any).DotCore;
    const p = { expected_ctc: "1200000", remote_expected_salary: "USD 30,000 per year" };
    const f = (label: string) => ({ label, kind: "text", el: {} });
    return {
      usd: C.valueFor("expected_ctc", p, f("Desired salary (USD)")),
      dollar: C.valueFor("expected_ctc", p, f("Expected compensation ($)")),
      hourly: C.valueFor("expected_ctc", p, f("Hourly rate")),
      inr: C.valueFor("expected_ctc", p, f("Expected CTC")),
      emptyRemote: C.valueFor("expected_ctc", { expected_ctc: "1200000", remote_expected_salary: "" }, f("Desired salary (USD)")),
    };
  });
  expect(r.usd).toBe("USD 30,000 per year");
  expect(r.dollar).toBe("USD 30,000 per year");
  expect(r.hourly).toBe("USD 30,000 per year");
  expect(r.inr).toContain("₹12,00,000");
  expect(r.emptyRemote).toBeUndefined();
});
