import { createHash, createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";

const sessionSettings = {
  toolPermission: "strict",
  historySize: 0,
  permissions: { allow: [], ask: [], deny: [
    "read_file(*)", "write_file(*)", "read_url(*)", "execute_url(*)",
    "download_url(*)", "command(*)", "unsandboxed(*)", "mcp(*)",
  ] },
};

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

async function runAntigravity({ system, task, reasoning }, ms) {
  // No app/database/API credentials in the model process environment.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    ["HOME", "PATH", "LANG", "LC_ALL", "USER", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"].includes(key)));
  env.AGY_CLI_DISABLE_AUTO_UPDATE = "true";
  const cwd = await mkdtemp(join(tmpdir(), "dot-answer-"));
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn("agy", ["--disable-slash-commands", "--input-format", "stream-json", "--output-format", "stream-json",
        "--print-timeout", `${Math.ceil(ms / 1000)}s`, "--effort", reasoning === "off" ? "low" : reasoning,
        "--settings", JSON.stringify(sessionSettings), "--log-file", join(cwd, "agy.log")],
      { cwd, env, stdio: ["pipe", "pipe", "ignore"], detached: true });
      const kill = () => { try { process.kill(-child.pid, "SIGKILL"); } catch { /* already exited */ } };
      const timer = setTimeout(() => { kill(); reject(new Error("Worker timed out")); }, ms);
      let output = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (data) => {
        output += data;
        if (output.length > 120_000) { kill(); reject(new Error("Worker response too large")); }
      });
      child.stdin.on("error", () => {});
      child.on("error", () => { clearTimeout(timer); reject(new Error("Could not launch Antigravity")); });
      child.on("close", (code) => {
        clearTimeout(timer);
        const final = output.split("\n").flatMap((line) => {
          try { const event = JSON.parse(line); return event.event === "result" ? [event.result] : []; }
          catch { return []; }
        }).at(-1);
        if (code === 0 && final?.status === "SUCCESS" && typeof final.response === "string") resolve(final.response);
        else reject(new Error("Antigravity did not return an answer"));
      });
      child.stdin.end(JSON.stringify({ event: "user", message: { content: `${system}\n\n${task}` } }) + "\n");
    });
  } finally { await rm(cwd, { recursive: true, force: true }); }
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
