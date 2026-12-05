import { expect, test } from "@playwright/test";
import { login, row } from "./helpers";

test("W1 inbox displays unmatched mail and updates the badge after linking and review", async ({ page }) => {
  test.setTimeout(90_000);
  await login(page);
  const fetched=page.waitForResponse((r)=>r.url().endsWith("/api/emails") && r.request().method()==="GET",{timeout:35_000});
  await page.getByTestId("stat-mail").click();
  const inbox=page.getByRole("dialog",{name:"Job inbox"});
  await expect(inbox).toBeVisible();
  expect((await fetched).ok()).toBeTruthy();
  await expect(inbox.getByRole("button",{name:"Check Gmail"})).toBeVisible();
  await expect(inbox.getByText("Software Engineer application received")).toBeVisible();
  const select=inbox.getByRole("combobox",{name:/Link .* to job/}).first();
  const value=await select.locator("option").filter({hasText:"Bain & Company"}).first().getAttribute("value");
  await select.selectOption(value!);
  await expect(inbox.getByText("No unmatched emails")).toBeVisible();
  await inbox.getByRole("tab",{name:"Matched",exact:true}).click();
  const msg=inbox.getByRole("article").filter({hasText:"Software Engineer application received"});
  await expect(msg.getByRole("button",{name:"Bain & Company"})).toBeVisible();
  await msg.getByRole("button",{name:"Mark reviewed"}).click();
  await expect(msg.getByRole("button",{name:"Mark reviewed"})).toHaveCount(0);
});

test("W2 Couldn’t apply saves reason and retry from Home without an applied date", async ({ page }) => {
  test.setTimeout(90_000);
  await login(page);
  const r=row(page,"ADA");
  const jobId=await r.getAttribute("data-job-id");
  const saved=(field:string)=>page.waitForResponse((res)=>res.url().endsWith("/api/jobs/"+jobId) && res.request().method()==="PATCH" && field in res.request().postDataJSON(),{timeout:30_000});
  const stageSaved=saved("stage");
  await r.getByTestId("stage-select").selectOption("blocked");
  expect((await stageSaved).ok()).toBeTruthy();
  await r.getByLabel("Why couldn’t you apply?").fill("Career site down");
  const reasonSaved=saved("blocked_reason");
  await r.getByLabel("Why couldn’t you apply?").press("Enter");
  expect((await reasonSaved).ok()).toBeTruthy();
  const dateSaved=saved("follow_up_at");
  await r.getByLabel("Retry date").fill("2027-01-02");
  expect((await dateSaved).ok()).toBeTruthy();
  await page.reload();
  await page.getByRole("tab",{name:/Couldn’t apply/}).click();
  await expect(row(page,"ADA").getByLabel("Why couldn’t you apply?")).toHaveValue("Career site down");
  await expect(row(page,"ADA").getByLabel("Retry date")).toHaveValue("2027-01-02");
  const staged=await (await page.request.get("/api/jobs")).json();
  const ada=staged.find((j:{id:string})=>j.id===jobId);
  expect(ada.stage).toBe("blocked");
  expect(ada.applied_at).toBeNull();
  await page.getByRole("link",{name:"Board"}).click();
  await expect(page.getByTestId("col-blocked").getByText("Career site down")).toBeVisible();
});

test("W3 guide, resume change note and posted salary are discoverable", async ({ page }) => {
  await login(page);
  await page.getByRole("button",{name:"Stage guide"}).click();
  await expect(page.getByRole("dialog",{name:"Stage guide"}).getByText("You tried to apply but couldn’t submit.",{exact:false})).toBeVisible();
  await page.keyboard.press("Escape");
  const r=row(page,"Bain & Company");
  await expect(r.getByText("₹12 lakh–₹15 lakh/year")).toBeVisible();
  await r.getByLabel("What changed in the resume").click();
  await expect(r.getByText("Original kept — no tailoring needed.")).toBeVisible();
});

test("W4 Gmail endpoint requires an authenticated session",async ({ request }) => {
  expect((await request.post("/api/emails/sync")).status()).toBe(401);
});

test("W5 Gmail rules avoid ambiguous job titles and skip promotions", async () => {
  const { identify, mailStage }=await import("../src/lib/gmail-rules");
  const companies=[{id:"c",name:"ExampleLabs"}];
  const jobs=[{id:"a",companyId:"c",title:"Frontend Developer",externalId:"4495751848"},{id:"b",companyId:"c",title:"Backend Engineer",externalId:"4497612704"}];
  expect(identify("jobs-noreply@linkedin.com","Application sent to ExampleLabs","",companies,jobs)).toMatchObject({jobId:null,exact:false});
  expect(identify("jobs-noreply@linkedin.com","Application sent to ExampleLabs","Frontend Developer",companies,jobs)).toMatchObject({jobId:"a",exact:true});
  expect(identify("jobs-noreply@linkedin.com","Application sent to ExampleLabs","",companies,jobs,"https://www.linkedin.com/jobs/view/4497612704/")).toMatchObject({jobId:"b",exact:true});
  expect(identify("promo@example.com","Job alert: New jobs","",companies,jobs)).toBeNull();
  expect(mailStage("interview","applied_ack")).toBeUndefined();
  expect(mailStage("blocked","applied_ack")).toBe("applied");
});
