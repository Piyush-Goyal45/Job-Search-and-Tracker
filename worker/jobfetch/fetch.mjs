// Fetch jobs from Bright Data's ready-made scrapers (Web Scraper API) with a hard cap per search.
// Usage: node worker/jobfetch/fetch.mjs <plan.json> <outDir>
// plan.json: [{ "name": "linkedin-india", "dataset_id": "...", "inputs": [{...}], "limit_per_input": 200 }]
// Every run is capped at inputs x limit_per_input records (1 record = 1 credit). Results: <outDir>/<name>.json
// Reads BRIGHTDATA_API_KEY from the environment. Never prints the key.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

const [planFile, outDir] = process.argv.slice(2);
const KEY = process.env.BRIGHTDATA_API_KEY;
if (!KEY) { console.error("BRIGHTDATA_API_KEY is not set"); process.exit(1); }
const API = "https://api.brightdata.com/datasets/v3";
const H = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Network blips must not kill a run: retry a request up to 8 times, 15 s apart.
async function req(url, opts) {
  for (let a = 1; ; a++) {
    try { return await fetch(url, opts); }
    catch (e) { if (a >= 8) throw e; console.log(`network error (${e.cause?.code ?? e.message}), retry ${a}/7`); await sleep(15000); }
  }
}
const plan = JSON.parse(readFileSync(planFile, "utf8"));
const maxCredits = plan.reduce((n, r) => n + r.inputs.length * r.limit_per_input, 0);
console.log(`plan: ${plan.length} run(s), at most ${maxCredits} records/credits`);

async function run(r) {
  const out = path.join(outDir, `${r.name}.json`);
  if (existsSync(out)) { console.log(`${r.name}: already downloaded, skipped`); return; }
  const snapFile = path.join(outDir, `${r.name}.snapshot`);
  let snapshot_id = existsSync(snapFile) ? readFileSync(snapFile, "utf8").trim() : "";
  if (snapshot_id) console.log(`${r.name}: resuming ${snapshot_id} (already started, not triggered again)`);
  else snapshot_id = await trigger(r, snapFile);
  await waitAndDownload(r, snapshot_id, out);
}

// Starting a job is never retried automatically: a lost reply could mean it started, and a second start would bill twice.
async function trigger(r, snapFile) {
  const q = new URLSearchParams({ dataset_id: r.dataset_id, type: "discover_new", discover_by: r.discover_by ?? "keyword", include_errors: "true" });
  const t = await fetch(`${API}/trigger?${q}`, { method: "POST", headers: H, body: JSON.stringify({ input: r.inputs, limit_per_input: r.limit_per_input }) });
  const tb = await t.text();
  if (!t.ok) throw new Error(`${r.name}: trigger failed HTTP ${t.status}: ${tb.slice(0, 300)}`);
  const { snapshot_id } = JSON.parse(tb);
  writeFileSync(snapFile, snapshot_id);
  console.log(`${r.name}: started ${snapshot_id} (cap ${r.inputs.length * r.limit_per_input})`);
  return snapshot_id;
}

async function waitAndDownload(r, snapshot_id, out) {
  for (let i = 0; ; i++) {
    await sleep(15000);
    const p = await (await req(`${API}/progress/${snapshot_id}`, { headers: H })).json().catch(() => ({}));
    if (p.status === "ready") { console.log(`${r.name}: ready, ${p.records} records, ${p.errors} errors`); break; }
    if (p.status === "failed" || p.status === "canceled") throw new Error(`${r.name}: ${p.status} ${JSON.stringify(p).slice(0, 300)}`);
    if (i % 8 === 0) console.log(`${r.name}: ${p.status ?? "?"}`);
    if (i > 240) throw new Error(`${r.name}: still not ready after 60 minutes (snapshot ${snapshot_id})`);
  }
  for (let a = 0; a < 10; a++) {
    const d = await req(`${API}/snapshot/${snapshot_id}?format=json`, { headers: H });
    if (d.status === 202) { await sleep(10000); continue; }
    if (!d.ok) throw new Error(`${r.name}: download failed HTTP ${d.status}`);
    const body = await d.text(); writeFileSync(out, body);
    const rows = JSON.parse(body);
    console.log(`${r.name}: saved ${rows.length} rows (${rows.filter((x) => x.error || x.error_code).length} error rows)`);
    return;
  }
  throw new Error(`${r.name}: snapshot not downloadable yet (${snapshot_id})`);
}

const results = await Promise.allSettled(plan.map(run));
results.forEach((x, i) => { if (x.status === "rejected") console.error(`FAILED ${plan[i].name}: ${x.reason.message}`); });
process.exit(results.some((x) => x.status === "rejected") ? 1 : 0);
