// Reads job emails the Gmail sync couldn't settle by rules and decides what needs Vishal's attention.
// Runs on dot's computer: Antigravity (free), Gemini as backup. Never replies to or changes anything in Gmail.
// Usage: TRIAGE_SCHEMA=public|test… DATABASE_URL=… node worker/email_triage.mjs [--once]
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { runAntigravity } from "./agy.mjs";
import { SYSTEM, buildTask, extractLinks, parseVerdict, nextStage, stageKind } from "./email_triage_lib.mjs";

const MAX_TRIES = 3;

async function gemini(task) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("No Gemini key");
  for (const model of ["gemini-3.5-flash", "gemini-flash-lite-latest", "gemini-3-flash-preview"]) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: "user", parts: [{ text: task }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 } }),
    }).catch(() => null);
    if (!r?.ok) continue;
    const j = await r.json().catch(() => null);
    const text = j?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    if (text) return text;
  }
  throw new Error("Gemini unavailable");
}

export async function judge(email, engines = { agy: runAntigravity, gemini }) {
  const task = buildTask(email);
  const links = extractLinks(email.body_html || "", email.body_text || "");
  try {
    return { ...parseVerdict(await engines.agy({ system: SYSTEM, task, reasoning: "low" }, 30_000), links), by: "antigravity" };
  } catch {
    return { ...parseVerdict(await engines.gemini(task), links), by: "gemini" };
  }
}

async function main() {
  const schema = process.env.TRIAGE_SCHEMA;
  if (!schema || !/^(public|test[a-z0-9_]*)$/.test(schema)) throw new Error("Set TRIAGE_SCHEMA explicitly");
  if (!process.env.DATABASE_URL) throw new Error("Missing DATABASE_URL");
  const url = new URL(process.env.DATABASE_URL);
  // A dedicated Supavisor session suits this long-lived polling worker.
  if (url.hostname.endsWith(".pooler.supabase.com") && url.port === "6543") url.port = "5432";
  const db = postgres(url.href, { max: 1, prepare: false, connect_timeout: 10, idle_timeout: 12,
    connection: { search_path: `${schema},pg_catalog`, application_name: "company-records-email-triage" } });
  const tries = new Map();
  let active = false;
  let stopping = false, lastError = 0, lastHeartbeat = Date.now();
  function reportDatabaseError(error) {
    if (Date.now() - lastError < 30_000) return;
    const code = typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? ` (${error.code})` : "";
    console.error(`email triage: database unavailable${code}; retrying`);
    lastError = Date.now();
  }
  const heartbeat = () => db`insert into meta(key,value) values ('email_triage_heartbeat', ${active ? 'reviewing' : 'idle'})
    on conflict (key) do update set value=excluded.value, updated_at=now()`.then(() => { lastHeartbeat = Date.now(); }).catch(reportDatabaseError);
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { stopping = true; });
  const once = process.argv.includes("--once");
  const watchdog = setInterval(() => {
    if (Date.now() - lastHeartbeat < 90_000) return;
    console.error("email triage: heartbeat stalled; supervisor will restart the worker");
    process.exit(1);
  }, 10_000).unref();
  await heartbeat();
  let pinging = false;
  const heartbeatTimer = setInterval(async () => {
    if (pinging) return;
    pinging = true;
    try { await heartbeat(); } finally { pinging = false; }
  }, 20_000);
  while (!stopping) {
    try {
      const [e] = await db`select e.*, c.name as company, j.title as job_title from emails e
        left join jobs j on j.id=e.job_id left join companies c on c.id=j.company_id
        where e.triage_state='pending' and e.body_text is not null and (j.id is null or not j.archived)
        order by e.created_at, e.id limit 1`;
      if (!e) { if (once) break; await wait(5_000); continue; }
      active = true;
      await heartbeat();
      let v;
      try { v = await judge(e); }
      catch {
        const n = (tries.get(e.id) ?? 0) + 1; tries.set(e.id, n);
        if (n >= MAX_TRIES) {
          await db`update emails set triage_state='failed', triaged_at=now() where id=${e.id} and triage_state='pending'`;
          tries.delete(e.id);
          console.warn(`email triage: message ${e.id.slice(0, 8)} needs manual review after ${n} attempts`);
        }
        await wait(3_000); continue;
      } finally {
        active = false;
        await heartbeat();
      }
      await db.begin(async (tx) => {
        const [row] = await tx`update emails set category=${v.category}, summary=${v.summary || null}, due_text=${v.due}, action_link=${v.link},
            kind=case when ${stageKind(v.kind)} <> 'other' then ${stageKind(v.kind)} else kind end,
            needs_review=case when ${v.category} in ('receipt','noise') then false else needs_review end,
            triage_state='ai', triaged_at=now()
          where id=${e.id} and triage_state='pending' returning id, job_id, received_at`;
        if (!row?.job_id || !["action", "update"].includes(v.category) || !["interview", "assessment", "take_home", "offer", "rejection"].includes(v.kind)) return;
        const [job] = await tx`select stage, applied_at from jobs where id=${row.job_id} and not archived for update`;
        if (!job) return;
        // An older email must not move a newer application (same guard as the Gmail sync).
        if (job.applied_at && row.received_at && new Date(row.received_at).getTime() < new Date(job.applied_at).getTime() - 86400000) return;
        const next = nextStage(job.stage, v.kind);
        if (!next) return;
        await tx`update jobs set stage=${next}, updated_at=now() where id=${row.job_id}`;
        await tx`insert into events(job_id,actor,type,detail) values(${row.job_id},'gmail','stage',${tx.json({ from: job.stage, to: next, by: "dot email triage", summary: v.summary })})`;
      });
      tries.delete(e.id);
      console.log(`triaged ${e.id.slice(0, 8)} -> ${v.category}/${v.kind} (${v.by})`);
    } catch (error) {
      reportDatabaseError(error);
      if (once) { clearInterval(heartbeatTimer); await db.end(); throw error; }
      await wait(5_000);
    }
  }
  clearInterval(heartbeatTimer);
  clearInterval(watchdog);
  await db.end();
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((err) => { console.error("email triage could not start:", err.message); process.exitCode = 1; });
