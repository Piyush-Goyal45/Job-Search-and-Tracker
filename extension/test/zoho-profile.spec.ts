import { test, expect } from "@playwright/test";
import path from "node:path";

const profile = {
  full_name: "Test Candidate", city: "Current City, Current State",
  college: "Example University", degree: "B.Tech", current_company: "Current Employer", current_title: "Engineer I",
  education_history: [
    { institution: "Example University", qualification: "B.Tech", field: "Computer Science", end_year: "2026" },
    { institution: "Example School", qualification: "Class XII (CBSE)", field: "Science", end_year: "2021" },
    { institution: "Example School", qualification: "Class X (CBSE)", end_year: "2019" },
  ],
  employment_history: [
    { company: "Current Employer", title: "Engineer I", current: true, summary: "Built web applications.", industry: "Software Services" },
    { company: "Previous Employer", title: "Engineering Intern", current: false, summary: "Built documentation." },
  ],
  current_address: { city: "Current City", state: "Current State", country: "India" },
  permanent_address: { line1: "Home Locality", city: "Home City", state: "Home State", postal_code: "123456", country: "India" },
  skills: ["React", "TypeScript", "HTML5", "Node.js", "SQL"],
  specializations: ["Web & Application Development"],
};

test.beforeEach(async ({ page }) => {
  await page.route("https://fixture.zohorecruit.com/apply", (r) => r.fulfill({ contentType: "text/html", body: "<body></body>" }));
  await page.goto("https://fixture.zohorecruit.com/apply");
  await page.addScriptTag({ path: path.join(__dirname, "../core.js") });
});

test("Zoho indexed rows use each record once and preserve a matching prefill on re-scan", async ({ page }) => {
  const snapshot = await page.evaluate(async (p) => {
    const C = (globalThis as unknown as { DotCore: { scan: () => unknown[]; plan: (f: unknown[], p: unknown) => Array<{ status: string }>; apply: (i: unknown) => Promise<unknown> } }).DotCore;
    document.body.innerHTML = `<form>${[0, 1, 2].map((i) =>
      `<div><label>Institute / School<input name="460790000000204149_${i}"></label>
      <label>Major / Department<input name="460790000000204151_${i}"></label>
      <label>Degree<input name="460790000000204153_${i}"></label></div>
      <div><label>Company<input name="460790000000204225_${i}" ${i === 1 ? 'value="Current Employer"' : ''}></label>
      <label>Occupation / Title<input name="460790000000204223_${i}"></label>
      <label>Summary<textarea name="460790000000204227_${i}"></textarea></label>
      <label>I currently work here<input type="checkbox" name="460790000000204231_${i}"></label></div>`).join("")}
      <fieldset><legend>Current address</legend><label>Street<input id="current-line"></label><label>City<input id="current-city"></label><label>Postal Code<input id="current-zip"></label></fieldset>
      <fieldset><legend>Permanent address</legend><label>Street<input id="home-line"></label><label>City<input id="home-city"></label><label>Postal Code<input id="home-zip"></label></fieldset>
      <label>Type below image text<input id="captcha" required></label></form>`;
    for (let round = 0; round < 2; round++) {
      for (const item of C.plan(C.scan(), p)) if (item.status === "fill" || item.status === "correct") await C.apply(item);
    }
    const fields = (s: string) => [...document.querySelectorAll<HTMLInputElement>(s)].map((x) => x.value);
    return {
      schools: fields('[name^="460790000000204149_"]'), degrees: fields('[name^="460790000000204153_"]'), jobs: fields('[name^="460790000000204225_"]'),
      titles: fields('[name^="460790000000204223_"]'),
      current: [...document.querySelectorAll<HTMLInputElement>('[name^="460790000000204231_"]')].map((e) => e.checked),
      addresses: fields('[id^="current-"],[id^="home-"]'), captcha: fields("#captcha"),
    };
  }, profile);
  expect(snapshot).toEqual({
    schools: ["Example University", "Example School", "Example School"], degrees: ["B.Tech", "Class XII (CBSE)", "Class X (CBSE)"],
    jobs: ["Previous Employer", "Current Employer", ""], titles: ["Engineering Intern", "Engineer I", ""], current: [false, true, false],
    addresses: ["", "Current City", "", "Home Locality", "Home City", "123456"], captcha: [""],
  });
});

test("Zoho chips add multiple verified skills, preserve existing tags and skip aliases and unsupported skills", async ({ page }) => {
  const values = await page.evaluate(async (p) => {
    const C = (globalThis as unknown as { DotCore: { scan: () => unknown[]; plan: (f: unknown[], p: unknown) => Array<{ status: string }>; apply: (i: unknown) => Promise<unknown> } }).DotCore;
    document.body.innerHTML = `<form><div>Skills set</div><lyte-dropdown lt-prop-type="multiple" data-max-selections="4">
    <div role="combobox" aria-controls="Skills_set" tabindex="0"><span data-selected-tag="HTML">HTML</span><input aria-label="Skill search"></div>
    </lyte-dropdown><lyte-drop-box role="listbox" id="Skills_set" hidden>${["HTML5", "React.js", "TypeScript", "NodeJS", "SQL", "C", "Azure"].map((t) =>
      `<lyte-drop-item role="option" style="display:block" ${t === "C" ? 'aria-selected="true"' : ""}>${t}</lyte-drop-item>`).join("")}</lyte-drop-box></form>`;
    const combo = document.querySelector("[role=combobox]")!;
    const menu = document.getElementById("Skills_set")!;
    combo.addEventListener("click", () => { menu.hidden = false; });
    menu.addEventListener("click", (e) => {
      const tag = (e.target as HTMLElement).textContent!;
      if (combo.querySelectorAll("[data-selected-tag]").length >= 4) return;
      const chip = document.createElement("span");
      chip.dataset.selectedTag = tag; chip.textContent = tag; combo.appendChild(chip);
      (e.target as HTMLElement).hidden = true;
      menu.hidden = true;
    });
    for (let round = 0; round < 2; round++) {
      for (const item of C.plan(C.scan(), p)) if (item.status === "fill" || item.status === "correct") await C.apply(item);
    }
    return [...combo.querySelectorAll("[data-selected-tag]")].map((chip) => chip.textContent);
  }, profile);
  expect(values).toEqual(["HTML", "React.js", "TypeScript", "NodeJS"]);
});

test("ambiguous existing title reserves its employer and leaves unidentified dates for review", async ({ page }) => {
  await page.evaluate(() => {
    document.body.innerHTML = '<form><label>Company<input name="460790000000204225_0" value="Current Employer"></label><label>Occupation / Title<input name="460790000000204223_0" value="Abbreviated title"></label><label>Company<input name="460790000000204225_1"></label><label>Company<input name="460790000000204225_2"></label><label>To<select required><option value="">Select</option><option>2026</option></select></label></form>';
  });
  const decisions = await page.evaluate((p) => {
    const C = (globalThis as unknown as { DotCore: { scan: () => unknown[]; plan: (f: unknown[], p: unknown) => Array<{ status: string; value?: string }> } }).DotCore;
    return C.plan(C.scan(), p).map((item) => [item.status, item.value ?? null]);
  }, profile);
  expect(decisions).toEqual([
    ["ok-existing", null], ["ok-existing", null], ["fill", "Previous Employer"], ["check", null], ["check", null],
  ]);
});
