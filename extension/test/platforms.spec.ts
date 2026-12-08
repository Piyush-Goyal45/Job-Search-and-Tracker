/* eslint-disable @typescript-eslint/no-explicit-any -- test code reads untyped page globals (DotCore, __state, chrome stubs) */
/* Acceptance per platform (plan §6.5): 0 values in the wrong field, fixed fields filled, every written question sent to the AI,
   resume attached, React/custom widgets update app state, and the extension never presses Next/Submit. */
import { test, expect, type Page, type Frame } from "@playwright/test";
import path from "node:path";
import { serve, startExtension, rows, state, questions, clicked, settle } from "./harness";

const SYN = path.join(__dirname, "fixtures/synthetic");
const PHONE = "9876543210";
type Exp = { sel: string; value?: string | RegExp; checked?: boolean; empty?: boolean; file?: boolean; frame?: string };
type Case = { name: string; host: string; file: string; expect: Exp[]; ai: RegExp[]; notAi?: RegExp[]; state?: Record<string, string | RegExp> };

const CASES: Case[] = [
  { name: "LinkedIn Easy Apply", host: "www.linkedin.com", file: "linkedin_easyapply.html", ai: [/React\.js/, /license or certification/],
    expect: [{ sel: "#fn", value: "Vishal" }, { sel: "#ln", value: "Sharma" }, { sel: "#cc", value: "in" }, { sel: "#ph", value: PHONE }, { sel: "#em", value: "vishal.sharma@sifars.com" },
      { sel: "#city", value: "Ludhiana, Punjab, India" }, { sel: "#up", file: true }, { sel: "#q2", value: "30" }, { sel: "#q3", value: "0" }, { sel: "#q4", value: "6" },
      { sel: "#r1y", checked: true }, { sel: "#q5", value: "Yes" }, { sel: "#q6", value: "No" }, { sel: "#q7", value: "Yes" }, { sel: "header input", empty: true }],
    state: { ph: PHONE, q2: "30", q4: "6", em: "vishal.sharma@sifars.com", "city__picked": /true/ } },
  { name: "Indeed Apply", host: "smartapply.indeed.com", file: "indeed_apply.html", ai: [/interested in this role/],
    expect: [{ sel: "#input-firstName", value: "Vishal" }, { sel: "[name=lastName]", value: "Sharma" }, { sel: "[name=phoneNumber]", value: "+91 " + PHONE }, { sel: "[name='location.city']", value: "Ludhiana, Punjab" },
      { sel: "#q_exp", value: "1" }, { sel: "[name=q_1][value='1']", checked: true }, { sel: "#q_edu", value: "Bachelor's" }, { sel: "#q_sal", value: "600000" }, { sel: "#q_why", value: /^Test answer/ }],
    state: { lastName: "Sharma", q_3: "600000" } },
  { name: "Workday", host: "sifars.wd5.myworkdayjobs.com", file: "workday_apply.html", ai: [/previously worked/],
    expect: [{ sel: "#source", value: "LinkedIn" }, { sel: "#country", value: "India" }, { sel: "#fnm", value: "Vishal" }, { sel: "#lnm", value: "Sharma" }, { sel: "#city", value: "Ludhiana" },
      { sel: "#pc", empty: true }, { sel: "#eml", value: "vishal.sharma@sifars.com" }, { sel: "#phonetype", value: "Mobile" }, { sel: "#cpc", value: "India (+91)" }, { sel: "#phn", value: PHONE },
      { sel: "#fm", empty: true }, { sel: "#fy", empty: true }, { sel: "#res", file: true }, { sel: "#aq1b", value: "Yes" }, { sel: "#aq2b", value: "No" }, { sel: "#aq3b", value: "No" },
      { sel: "#gender", value: "Male" }, { sel: "#agree", checked: false }],
    state: { source: "LinkedIn", phonetype: "Mobile", aq3: "No", fnm: "Vishal" } },
  { name: "iCIMS (iframe)", host: "careers-sifars.icims.com", file: "icims_apply.html", ai: [],
    expect: [{ frame: "icims", sel: "[name='PersonProfileFields.FirstName']", value: "Vishal" }, { frame: "icims", sel: "[name='PersonProfileFields.LastName']", value: "Sharma" },
      { frame: "icims", sel: "[name='PersonProfileFields.Email']", value: "vishal.sharma@sifars.com" }, { frame: "icims", sel: "[name='PersonProfileFields.PhoneNumber']", value: "+91 " + PHONE },
      { frame: "icims", sel: "#AddressCity", value: "Ludhiana" }, { frame: "icims", sel: "#edu", value: "Bachelor's Degree" }, { frame: "icims", sel: "#rel", value: "Yes" },
      { frame: "icims", sel: "#ref", value: "LinkedIn" }, { frame: "icims", sel: "#res", file: true }] },
  { name: "Taleo", host: "sifars.taleo.net", file: "taleo_apply.html", ai: [/18 years of age/],
    expect: [{ sel: "[id$=FirstName]", value: "Vishal" }, { sel: "[id$=LastName]", value: "Sharma" }, { sel: "#tl-email", value: "vishal.sharma@sifars.com" }, { sel: "#tl-mobile", value: "+91 " + PHONE },
      { sel: "#tl-country", value: "1" }, { sel: "#tl-city", value: "Ludhiana" }, { sel: "#a18y", checked: true }, { sel: "#spn", checked: true }] },
  { name: "SuccessFactors", host: "career5.successfactors.eu", file: "successfactors_apply.html", ai: [],
    expect: [{ sel: "#fbclc_fName", value: "Vishal" }, { sel: "#fbclc_lName", value: "Sharma" }, { sel: "#fbclc_email", value: "vishal.sharma@sifars.com" }, { sel: "#fbclc_cell", value: "+91 " + PHONE },
      { sel: "#fbclc_country", value: "IN" }, { sel: "#fbclc_avail", value: /^20\d\d-\d\d-\d\d$/ }, { sel: "#fbclc_np", value: "Up to 1 month" }, { sel: "#fbclc_resume", file: true }] },
  { name: "SmartRecruiters (shadow DOM)", host: "jobs.smartrecruiters.com", file: "smartrecruiters_apply.html", ai: [/Message to the Hiring Team/],
    expect: [{ sel: "#w-fn >> input", value: "Vishal" }, { sel: "#w-ln >> input", value: "Sharma" }, { sel: "#w-em >> input", value: "vishal.sharma@sifars.com" }, { sel: "#w-ph >> input", value: "+91 " + PHONE },
      { sel: "#w-ci >> input", value: "Ludhiana" }, { sel: "#w-li >> input", value: /linkedin\.com\/in\// }, { sel: "#sr-resume", file: true }],
    state: { "w-fn": "Vishal", "w-em": "vishal.sharma@sifars.com" } },
  { name: "BambooHR", host: "sifars.bamboohr.com", file: "bamboohr_apply.html", ai: [],
    expect: [{ sel: "#firstName", value: "Vishal" }, { sel: "#lastName", value: "Sharma" }, { sel: "#email", value: "vishal.sharma@sifars.com" }, { sel: "#phone", value: "+91 " + PHONE }, { sel: "#city", value: "Ludhiana" },
      { sel: "#resumeFileId", file: true }, { sel: "#dateAvailable", value: /^20\d\d-\d\d-\d\d$/ }, { sel: "#desiredPay", value: /6,00,000/ }, { sel: "#websiteUrl", value: /github\.com/ },
      { sel: "#linkedinUrl", value: /linkedin\.com/ }, { sel: "#college", value: "Lovely Professional University" }, { sel: "#ref", empty: true }] },
  { name: "Internshala", host: "internshala.com", file: "internshala_apply.html", ai: [/hired for this role/, /laptop/, /availability/],
    expect: [{ sel: "#cover_letter", value: /^Test answer/ }, { sel: "#q_2", value: /github\.com/ }, { sel: "#loc", value: "Ludhiana" }, { sel: "#pf", value: /github\.com/ }] },
  { name: "Wellfound", host: "wellfound.com", file: "wellfound_apply.html", ai: [/interests you/],
    expect: [{ sel: "#userNote", value: /^Test answer/ }, { sel: "#reloc", value: "Yes" }] },
  { name: "Foundit", host: "www.foundit.in", file: "foundit_apply.html", ai: [],
    expect: [{ sel: "#fq1", value: "1" }, { sel: "#fq2", value: "0" }, { sel: "#fq3", value: "600000" }, { sel: "#fq4", value: "15-30 days" }, { sel: "#fq5", value: "Yes" }] },
  { name: "Shine", host: "www.shine.com", file: "shine_apply.html", ai: [/React\.js/],
    expect: [{ sel: "#s1", value: "Ludhiana, Punjab" }, { sel: "#s2", value: "B.Tech/B.E." }, { sel: "#s3", value: "2026" }] },
  { name: "Apna", host: "apna.co", file: "apna_apply.html", ai: [/two-wheeler/],
    expect: [{ sel: "#a1", value: "Vishal Sharma" }, { sel: "[name=edu][value=grad]", checked: true }, { sel: "[name=gender][value=m]", checked: true }] },
  { name: "Hirist", host: "www.hirist.tech", file: "hirist_apply.html", ai: [],
    expect: [{ sel: "#h1", value: "0" }, { sel: "#h2", value: "6" }, { sel: "#h3", value: "30" }, { sel: "#h4", value: "Sifars" }, { sel: "#h5", value: "Software Engineer Intern" }] },
];

async function frameFor(page: Page, e: Exp): Promise<Frame> { return e.frame ? page.frames().find((f) => f.url().includes("srcdoc") || f.name().includes(e.frame!)) ?? page.mainFrame() : page.mainFrame(); }
async function read(page: Page, e: Exp) {
  const f = await frameFor(page, e); const loc = f.locator(e.sel).first();
  return loc.evaluate((el: any) => ({ tag: el.tagName, value: el.tagName === "BUTTON" ? el.textContent.trim() : el.tagName === "SELECT" ? el.value : el.value ?? el.textContent,
    selText: el.tagName === "SELECT" ? el.options[el.selectedIndex]?.text.trim() : null, checked: el.checked, files: el.files?.length ?? 0, fname: el.files?.[0]?.name }));
}

for (const c of CASES) {
  test(c.name, async ({ page }) => {
    await serve(page, path.join(SYN, c.file), c.host);
    await startExtension(page);
    const problems: string[] = [];
    for (const e of c.expect) {
      const v = await read(page, e);
      if (e.file) { if (v.files !== 1 || v.fname !== "vishal_sharma_sifars.pdf") problems.push(`${e.sel}: resume not attached`); continue; }
      if (e.checked !== undefined) { if (Boolean(v.checked) !== e.checked) problems.push(`${e.sel}: checked=${v.checked}, want ${e.checked}`); continue; }
      if (e.empty) { if (v.value) problems.push(`${e.sel}: should stay empty, got "${v.value}"`); continue; }
      const got = String(v.value ?? ""); const alt = v.selText ?? "";
      const ok = e.value instanceof RegExp ? e.value.test(got) || e.value.test(alt) : got === e.value || alt === e.value;
      if (!ok) problems.push(`${e.sel}: got "${got}"${alt ? ` / "${alt}"` : ""}, want ${e.value}`);
    }
    const qs = (await questions(page)).map((q) => q.question);
    for (const rx of c.ai) if (!qs.some((q) => rx.test(q))) problems.push(`AI was not asked ${rx} (asked: ${JSON.stringify(qs)})`);
    for (const [k, want] of Object.entries(c.state ?? {})) { const st = await state(page); const got = String(st[k] ?? ""); if (want instanceof RegExp ? !want.test(got) : got !== want) problems.push(`app state ${k}="${got}", want ${want}`); }
    const pressed = await clicked(page); if (pressed.length) problems.push(`extension pressed ${pressed.join(", ")}`);
    const rs = await rows(page);
    if (rs.some((r) => r.status === "pending")) problems.push("rows still pending");
    expect(problems, `${c.name}\nrows:\n${rs.map((r) => `${r.status}\t${r.label}\t${r.value}\t${r.note}`).join("\n")}`).toEqual([]);
    // the review panel shows the counts
    await expect(page.locator("#dot-apply-panel-host .sum")).toContainText("filled");
  });
}

test("Naukri chatbot: answers each recruiter question when you press Fill new fields, never presses Save", async ({ page }) => {
  await serve(page, path.join(SYN, "naukri_chatbot.html"), "www.naukri.com");
  await startExtension(page);
  expect(await page.locator("input[value='1 Month']").isChecked()).toBe(true);
  expect(await page.locator("[name=qp]").inputValue()).toBe("");
  for (let i = 0; i < 3; i++) { await page.evaluate(() => (window as any).__userSave()); await page.waitForTimeout(900); await page.evaluate(() => new Promise((res) => (window as any).__listeners[0]({ cmd: "rescan" }, {}, res))); await settle(page); }   // you press "Fill new fields" for each new question
  await page.evaluate(() => (window as any).__userSave());
  const answers = await page.evaluate(() => (window as any).__answers);
  expect(answers[0]).toEqual(["What is your notice period?", "1 Month"]);
  expect(answers[1]).toEqual(["What is your current CTC in lakhs per annum?", "0"]);
  expect(answers[2][1]).toMatch(/^Test answer: Please describe a project/);
  expect(answers[3][1]).toMatch(/React/);
  expect(await clicked(page)).toEqual([]);
});

test("Multi-step form: fills only the step on screen, then the next step on the next Start, and keeps your edits", async ({ page }) => {
  await serve(page, path.join(SYN, "multistep_apply.html"), "careers.multistep.example");
  await startExtension(page);
  // step 1 filled
  await expect(page.locator("#first")).toHaveValue("Vishal");
  await expect(page.locator("#email")).toHaveValue("vishal.sharma@sifars.com");
  await expect(page.locator("#ry")).toBeChecked();
  // step 2 (hidden) untouched: no value, no choice, no file, no AI question asked for it
  await expect(page.locator("#city")).toHaveValue("");
  expect(await page.locator("#ay").isChecked()).toBe(false);
  expect(await page.locator("#res").evaluate((e: HTMLInputElement) => e.files?.length ?? 0)).toBe(0);
  expect((await questions(page)).map((q) => q.question).join("|")).not.toMatch(/work with us/);
  // you change a filled value, then go to step 2 yourself
  await page.locator("#first").fill("Vish");
  await page.locator("#next").click();
  await settle(page);
  // dot does not watch the page: step 2 stays empty until you press Start again
  await page.waitForTimeout(1500);
  await expect(page.locator("#city")).toHaveValue("");
  expect(await page.locator("#ay").isChecked()).toBe(false);
  await page.evaluate(() => new Promise((res) => (window as any).__listeners[0]({ cmd: "start" }, {}, res)));  // Start again fills the new step
  await settle(page);
  await expect(page.locator("#city")).toHaveValue(/Ludhiana/);
  await expect(page.locator("#ay")).toBeChecked();
  expect(await page.locator("#res").evaluate((e: HTMLInputElement) => e.files?.[0]?.name)).toBe("vishal_sharma_sifars.pdf");
  await expect(page.locator("#why")).toHaveValue(/^Test answer/);
  await expect(page.locator("#first")).toHaveValue("Vish");   // your edit survives
  // "Fill new fields" with step 1 back on screen also keeps your edit
  await page.evaluate(() => { document.getElementById("step1")!.style.display = "block"; });
  await page.evaluate(() => new Promise((res) => (window as any).__listeners[0]({ cmd: "rescan" }, {}, res)));
  await settle(page);
  await expect(page.locator("#first")).toHaveValue("Vish");
  expect(await clicked(page)).not.toContain("submit");
});

test("Written answer uses field guidance and never overwrites a value entered while waiting", async ({ page }) => {
  await page.route("https://careers.limit.example/apply", (route) => route.fulfill({
    contentType: "text/html",
    body: '<form><label for="why">Why do you want to work with us?</label><textarea id="why" maxlength="90" aria-describedby="hint"></textarea><span id="hint">Maximum of 50 characters</span></form>',
  }));
  await page.goto("https://careers.limit.example/apply");
  await startExtension(page, true);
  await expect.poll(() => questions(page)).toEqual([expect.objectContaining({
    question: expect.stringContaining("Maximum of 50 characters"), max_length: 90,
  })]);
  await page.locator("#why").fill("I typed this while waiting.");
  await page.evaluate(() => (window as any).__releaseAnswer());
  await settle(page);
  await expect(page.locator("#why")).toHaveValue("I typed this while waiting.");
  expect(await rows(page)).toContainEqual(expect.objectContaining({ status: "check", note: expect.stringContaining("Existing value kept") }));
});

test("no watching: Start fills once, later changes and your edits are left alone, ✕ stops everything", async ({ page }) => {
  await page.setContent(`<form><label for="a">First name</label><input id="a" name="first_name"><label for="b">Email</label><input id="b" name="email" type="email"><div id="more"></div></form>`);
  await startExtension(page);
  await expect(page.locator("#a")).toHaveValue("Vishal");
  // you type over a filled value, then the page re-renders the field and a new field appears
  await page.locator("#a").fill("Mine");
  await page.evaluate(() => {
    const old = document.getElementById("a")!; const fresh = old.cloneNode() as HTMLInputElement; fresh.value = ""; old.replaceWith(fresh);
    document.getElementById("more")!.innerHTML = '<label for="c">Last name</label><input id="c" name="last_name">';
  });
  await page.waitForTimeout(2000);
  await expect(page.locator("#c")).toHaveValue("");            // new field: not filled by itself
  await expect(page.locator("#a")).toHaveValue("");            // dot did not refill the re-rendered field either
  // you type in the new field, then press "Fill new fields": your typing stays
  await page.locator("#c").fill("Typed");
  await page.evaluate(() => new Promise((res) => (window as any).__listeners[0]({ cmd: "rescan" }, {}, res)));
  await settle(page);
  await expect(page.locator("#c")).toHaveValue("Typed");
  // ✕ : stop, and nothing is touched afterwards
  await page.evaluate(() => new Promise((res) => (window as any).__listeners[0]({ cmd: "stop" }, {}, res)));
  await page.evaluate(() => { (document.getElementById("b") as HTMLInputElement).value = ""; document.getElementById("more")!.insertAdjacentHTML("beforeend", '<label for="d">City</label><input id="d" name="city">'); });
  await page.waitForTimeout(1500);
  await expect(page.locator("#d")).toHaveValue("");
  await expect(page.locator("#b")).toHaveValue("");
  expect(await page.locator("#dot-apply-panel-host").count()).toBe(0);
});
