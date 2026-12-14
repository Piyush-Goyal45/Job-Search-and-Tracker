// Clean Bright Data job results: one shape for all sites, drop what doesn't fit, remove duplicates.
// Usage: node worker/jobfetch/filter.mjs <outDir> <results.json> [more.json ...]
// Writes <outDir>/kept.json, <outDir>/dropped.json and prints the counts.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [outDir, ...files] = process.argv.slice(2);
const NOW = Date.now(), DAY = 86400000, MAX_AGE_DAYS = 8;

const RELEVANT = /\b(ai|a\.i\.|ml|machine learning|gen ?ai|generative|llms?|nlp|agentic|agents?|artificial intelligence|deep learning|data scien\w*|prompt|rag|computer vision|mlops|python)\b/i;
const TOO_SENIOR = /\b(senior|sr\.?|snr|lead|staff|principal|manager|architect|director|head|vp|vice president|chief|avp|distinguished|expert)\b/i;
const NOT_A_JOB = /\b(intern|internship|unpaid|volunteer|freelance trainer|tutor|teacher|faculty|professor|lecturer)\b/i;
const NOT_INDIA_OK = /(must|should|need to)\s+(be\s+)?(located|based|resid\w*|living)\s+in\s+(the\s+)?(us|u\.s\.|usa|united states|uk|united kingdom|europe|eu|canada|australia|latam|latin america)|authori[sz]ed to work in (the\s+)?(us|u\.s\.|usa|united states|uk|canada|eu)|(us|u\.s\.) citizens?(hip)? (only|required)|green card|\bw-?2\b|security clearance|eligible to work in (the\s+)?(us|usa|united states|uk|canada|eu)|(us|usa|eu|uk)[- ]based (candidates|applicants) only/i;
const REMOTE_PLACE = /remote|anywhere|worldwide|global|india|apac|asia/i;

function yearsAsked(text) {
  const t = String(text || "").replace(/\s+/g, " ");
  const re = /(?:minimum|min\.?|at least|over)?\s*(\d{1,2})\s*(?:\+|plus)?\s*(?:-|–|to)?\s*(\d{1,2})?\s*\+?\s*(?:years?|yrs?)/gi;
  let best = null, m;
  while ((m = re.exec(t))) {
    const near = t.slice(Math.max(0, m.index - 40), m.index + m[0].length + 60).toLowerCase();
    if (!/experience|exp\b|hands-on|working/.test(near)) continue;
    const n = Number(m[1]);
    if (n > 0 && n < 30) best = best == null ? n : Math.min(best, n);
  }
  return best;
}
const html = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const norm = (s) => String(s || "").toLowerCase().replace(/\b(pvt|private|ltd|limited|inc|llc|llp|corp|corporation|technologies|technology|solutions|software|india|co)\b\.?/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const cleanUrl = (u) => { try { const x = new URL(u); x.hash = ""; for (const k of [...x.searchParams.keys()]) if (/^(utm_|trk|refId|trackingId|position|pageNum|from|src|ao|cs|ctt_|jrtk|guid)/i.test(k)) x.searchParams.delete(k); return x.toString(); } catch { return u; } };

function shape(r, file) {
  const src = path.basename(file, ".json");
  if (r.jobid !== undefined || /indeed/.test(src)) return {
    platform: "Indeed", external_id: r.jobid, url: cleanUrl(r.url), title: r.job_title, company: r.company_name,
    location: r.job_location || r.location, posted: r.date_posted_parsed || null, expired: r.is_expired === true,
    description: r.description_text || html(r.description), seniority: null, applicants: null, salary: r.salary_formatted || null, run: src };
  if (/glassdoor/.test(src)) return {
    platform: "Glassdoor", external_id: String(r.job_posting_id ?? ""), url: cleanUrl(r.url), title: r.job_title, company: r.company_name,
    location: r.job_location, posted: null, expired: false, description: html(r.job_overview), seniority: null, applicants: null,
    salary: r.pay_range_glassdoor_est ? `${r.pay_range_glassdoor_est} ${r.pay_range_currency ?? ""} (Glassdoor estimate)` : null, run: src };
  return {
    platform: "LinkedIn", external_id: String(r.job_posting_id ?? ""), url: cleanUrl(r.url), title: r.job_title, company: r.company_name,
    location: r.job_location, posted: r.job_posted_date || null, expired: r.application_availability === false,
    description: html(r.job_description_formatted) || r.job_summary || "", seniority: r.job_seniority_level || null,
    applicants: Number.isFinite(r.job_num_applicants) ? r.job_num_applicants : null,
    salary: r.job_base_pay_range || (r.base_salary?.min_amount ? `${r.base_salary.currency ?? ""} ${r.base_salary.min_amount}–${r.base_salary.max_amount} ${r.base_salary.payment_period ?? ""}`.trim() : null), run: src };
}

const kept = [], dropped = [], counts = {}, seenId = new Set(), seenUrl = new Set(), seenPair = new Map();
const drop = (j, why) => { counts[why] = (counts[why] || 0) + 1; dropped.push({ why, platform: j.platform, title: j.title, company: j.company, url: j.url }); };
let total = 0, errorRows = 0;
const ORDER = { LinkedIn: 0, Indeed: 1, Glassdoor: 2 };
const all = [];
for (const f of files) {
  for (const r of JSON.parse(readFileSync(f, "utf8"))) { total++; if (r.error || r.error_code || !(r.job_title || r.title)) { errorRows++; continue; } all.push(shape(r, f)); }
}
all.sort((a, b) => ORDER[a.platform] - ORDER[b.platform]);
for (const j of all) {
  const idKey = `${j.platform}:${j.external_id}`;
  if (j.external_id && seenId.has(idKey)) { drop(j, "duplicate (same job id)"); continue; }
  if (seenUrl.has(j.url)) { drop(j, "duplicate (same link)"); continue; }
  seenId.add(idKey); seenUrl.add(j.url);
  if (j.expired) { drop(j, "closed / expired"); continue; }
  if (j.posted && NOW - Date.parse(j.posted) > MAX_AGE_DAYS * DAY) { drop(j, `older than ${MAX_AGE_DAYS} days`); continue; }
  if (NOT_A_JOB.test(j.title)) { drop(j, "internship / not a job"); continue; }
  if (TOO_SENIOR.test(j.title)) { drop(j, "senior title"); continue; }
  if (!RELEVANT.test(j.title)) { drop(j, "not an AI/ML/Python role"); continue; }
  const yrs = yearsAsked(j.description);
  if (yrs != null && yrs >= 4) { drop(j, "asks for 4+ years"); continue; }
  j.years_asked = yrs;
  const remoteRun = /remote/.test(j.run);
  if (remoteRun) {
    if (!REMOTE_PLACE.test(j.location || "")) { drop(j, "remote search: tied to a city/country outside India"); continue; }
    if (NOT_INDIA_OK.test(j.description)) { drop(j, "remote: only for US/EU/UK residents"); continue; }
  } else if (!/india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|gurugram|gurgaon|noida|chennai|kolkata|ahmedabad|chandigarh|mohali|jaipur|kochi|indore|remote|telangana|karnataka|maharashtra|haryana|tamil|kerala|gujarat|punjab|uttar pradesh|west bengal/i.test(j.location || "")) { drop(j, "not in India"); continue; }
  const pair = `${norm(j.company)}|${norm(j.title)}`;
  if (seenPair.has(pair)) { const first = seenPair.get(pair); (first.also_on ||= []).push({ platform: j.platform, url: j.url }); drop(j, "duplicate (same company + title on another site/search)"); continue; }
  j.work_mode = remoteRun || /remote/i.test(j.location || "") ? "Remote" : null;
  seenPair.set(pair, j); kept.push(j);
}
writeFileSync(path.join(outDir, "kept.json"), JSON.stringify(kept, null, 1));
writeFileSync(path.join(outDir, "dropped.json"), JSON.stringify(dropped, null, 1));
console.log(`rows fetched: ${total} | error rows: ${errorRows} | kept: ${kept.length} | dropped: ${dropped.length}`);
for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`  dropped, ${k}: ${v}`);
const by = (k) => Object.entries(kept.reduce((m, j) => ((m[j[k] ?? "?"] = (m[j[k] ?? "?"] || 0) + 1), m), {})).map(([a, b]) => `${a} ${b}`).join(", ");
console.log(`kept by site: ${by("platform")}`);
console.log(`kept, years asked: none stated ${kept.filter((j) => j.years_asked == null).length}, 0-1 ${kept.filter((j) => j.years_asked != null && j.years_asked <= 1).length}, 2-3 ${kept.filter((j) => j.years_asked >= 2 && j.years_asked <= 3).length}`);
