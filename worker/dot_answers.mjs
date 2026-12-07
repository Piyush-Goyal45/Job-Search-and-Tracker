import { createHash, createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { runAntigravity } from "./agy.mjs";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";



function cryptKey() {
  const secret = process.env.DOT_QUEUE_SECRET;
  if (!secret) throw new Error("Missing dot queue secret");
  return createHash("sha256").update("dot-answer-queue:" + secret).digest();
}
function unseal(payload) {
  const [iv, tag, body] = payload.split(".").map((s) => Buffer.from(s, "base64"));
  const cipher = createDecipheriv("aes-256-gcm", cryptKey(), iv);
  cipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([cipher.update(body), cipher.final()]).toString("utf8"));
}
function seal(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cryptKey(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((x) => x.toString("base64")).join(".");
}

async function main() {
  if (process.argv.includes("--smoke")) {
    const response = await runAntigravity({ system: "Return JSON only, no tools.", task: 'Say {"ok":true}.', reasoning: "low" }, 20_000);
    if (!/"ok"\s*:\s*true/.test(response)) throw new Error("Unexpected smoke response");
    console.log("Antigravity smoke passed");
    return;
  }
  const schema = process.env.DOT_QUEUE_SCHEMA;
  if (!schema || !/^(public|test[a-z0-9_]*)$/.test(schema)) throw new Error("Set DOT_QUEUE_SCHEMA explicitly");
  if (!process.env.DOT_QUEUE_DATABASE_URL) throw new Error("Missing DOT_QUEUE_DATABASE_URL");
  cryptKey();
  const db = postgres(process.env.DOT_QUEUE_DATABASE_URL, { max: 1, prepare: false, connect_timeout: 5 });
  const queue = db`${db(schema)}.${db("dot_answer_queue")}`;
  let lastCleanup = 0;
  let lastError = 0;
  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => { stopping = true; });
  while (!stopping) {
    try {
      if (Date.now() - lastCleanup > 30_000) {
        await db`delete from ${queue} where expires_at <= now()`;
        lastCleanup = Date.now();
      }
      const [row] = await db`with next_job as (
        select id from ${queue} where state='pending' and expires_at > now()
        order by expires_at for update skip locked limit 1
      ) update ${queue} q set state='running' from next_job n where q.id=n.id
        returning q.id, q.payload, extract(epoch from (q.expires_at - now())) * 1000 as remaining`;
      if (!row) { await wait(1_000); continue; }
      try {
        const task = unseal(row.payload);
        if (task.id !== row.id || typeof task.system !== "string" || typeof task.task !== "string" ||
            task.system.length + task.task.length > 150_000 ||
            !["off", "low", "medium", "high"].includes(task.reasoning)) throw new Error("Invalid batch");
        const response = await runAntigravity(task, Math.min(21_000, Number(row.remaining) - 300));
        await db`update ${queue} set state='done', payload='', result=${seal({id: row.id, text: response})}
          where id=${row.id} and expires_at > now()`;
      } catch {
        await db`update ${queue} set state='failed', payload='' where id=${row.id}`;
      }
    } catch {
      if (Date.now() - lastError > 30_000) {
        console.error("dot answer queue unavailable; retrying");
        lastError = Date.now();
      }
      await wait(3_000);
    }
  }
  await db.end();
}
main().catch(() => { console.error("dot worker could not start or smoke check failed"); process.exitCode = 1; });
