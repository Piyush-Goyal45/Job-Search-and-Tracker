// Put cleaned jobs (kept.json from filter.mjs) into the dashboard as stage "Saved".
// Usage: node worker/jobfetch/import.mjs <kept.json>          (dry run: counts only, writes nothing)
//        node worker/jobfetch/import.mjs <kept.json> --save   (writes)
// Uses DATABASE_URL (the dashboard's limited login). Skips jobs already tracked (same link or same site job id).
import { readFileSync } from "node:fs";
import postgres from "postgres";

const [file, flag] = process.argv.slice(2);
const SAVE = flag === "--save";
const jobs = JSON.parse(readFileSync(file, "utf8"));
const sql = postgres(process.env.DATABASE_URL, { prepare: false, ssl: "require", max: 1 });
const normCompany = (s) => (s || "").toLowerCase()
  .replace(/\b(pvt|private|ltd|limited|inc|llc|llp|lp|corp|corporation|technologies|technology|solutions|software|india|co)\b\.?/g, " ")
  .replace(/[^a-z0-9]+/g, " ").trim();

// One standard link per job, so the same job is recognised however it was opened or saved.
const canonical = (j) => {
  if (j.platform === "LinkedIn" && /^\d+$/.test(j.external_id || "")) return `https://www.linkedin.com/jobs/view/${j.external_id}`;
  if (j.platform === "Indeed" && j.external_id) return `https://in.indeed.com/viewjob?jk=${j.external_id}`;
  return j.url;
};
for (const j of jobs) j.url = canonical(j);
const have = await sql`select url, platform, external_id from jobs`;
const haveUrl = new Set(have.map((r) => r.url));
const haveId = new Set(have.filter((r) => r.external_id).map((r) => `${r.platform}:${r.external_id}`));
let added = 0, skipped = 0;
for (const j of jobs) {
  if (haveUrl.has(j.url) || (j.external_id && haveId.has(`${j.platform}:${j.external_id}`))) { skipped++; continue; }
  if (!SAVE) { added++; continue; }
  const also = (j.also_on || []).map((a) => `${a.platform}: ${a.url}`).join("\n");
  const notes = [`Found by Bright Data (${j.platform}, search "${j.run}") on ${new Date().toISOString().slice(0, 10)}.`,
    j.years_asked != null ? `Asks for about ${j.years_asked}+ years of experience.` : "Years of experience not stated.",
    also ? `Also listed on:\n${also}` : ""].filter(Boolean).join("\n");
  await sql.begin(async (tx) => {
    const name = (j.company || "Unknown company").slice(0, 200);
    const [co] = await tx`insert into companies (name, name_norm) values (${name}, ${normCompany(name) || name.toLowerCase()})
      on conflict (name_norm) do update set name = companies.name returning id`;
    const [row] = await tx`insert into jobs (company_id, title, platform, url, apply_url, external_id, location, work_mode, experience,
        jd_text, posted_at, applicants, salary_text, notes, stage, created_by)
      values (${co.id}, ${String(j.title).slice(0, 300)}, ${j.platform}, ${j.url}, ${j.url}, ${j.external_id || null}, ${j.location || null},
        ${j.work_mode}, ${j.seniority || (j.years_asked != null ? `${j.years_asked}+ years` : null)}, ${(j.description || "").slice(0, 30000) || null},
        ${j.posted ? j.posted.slice(0, 10) : null}, ${j.applicants}, ${j.salary}, ${notes}, 'saved', 'claude')
      on conflict (url) do nothing returning id`;
    if (row) await tx`insert into events (job_id, actor, type, detail) values (${row.id}, 'claude', 'created', ${tx.json({ source: "Bright Data", platform: j.platform, search: j.run })})`;
  });
  added++;
}
console.log(`${SAVE ? "added" : "would add"}: ${added} | already tracked, skipped: ${skipped}`);
await sql.end();
