import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { decrypt, encrypt } from "../src/lib/crypto-box";
import { login } from "./helpers";

test("dot batch validates lengths, selectable answers and claims before autofill", async ({ page, request }) => {
  const schema = process.env.E2E_DB_SCHEMA || "test";
  if (process.env.BASE_URL || !schema || !/^test[a-z0-9_]*$/.test(schema)) throw new Error("Explicit playright test schema required");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, connection: { search_path: `${schema},pg_catalog` } });
  await login(page);
  const setup = await page.request.put("/api/settings", { data: { ai: { provider: "dot-antigravity", model: "default", reasoning: "low" } } });
  expect(setup.ok()).toBeTruthy();
  const token = (await (await page.request.post("/api/settings/token")).json()).token;
  const headers = { Authorization: `Bearer ${token}` };
  const q = [
    { id: "ok", question: "Which language?", max_length: 2, options: ["JS", "Go"] },
    { id: "over", question: "Why this role? (max 8 characters)", max_length: 10 },
    { id: "invalid", question: "Which option?", options: ["Yes", "No"] },
    { id: "claim", question: "What production experience do you have?" },
  ];
  const pending = request.post("/api/autofill/answers", { headers, data: { questions: q } });
  try {
    let row: { id: string; payload: string } | undefined;
    await expect.poll(async () => {
      const [next] = await sql<{ id: string; payload: string }[]>`select id, payload from dot_answer_queue where state='pending'`;
      row = next;
      return Boolean(row);
    }, { timeout: 3_500, intervals: [100, 200, 300] }).toBe(true);
    expect(row!.payload).not.toContain("Why this role?");
    const payload = JSON.parse(decrypt(row!.payload, "dot-queue"));
    expect(payload.task).toContain('"max_characters":8');
    expect(payload.task).toContain('"max_characters":500');
    const text = JSON.stringify({ answers: [
      { id: "ok", answer: "js" }, { id: "over", answer: "12345678." },
      { id: "invalid", answer: "Yes for sure" }, { id: "claim", answer: "I built a production Kubernetes cluster." },
    ] });
    await sql`update dot_answer_queue set state='done', result=${encrypt(JSON.stringify({ id: row!.id, text }), "dot-queue")} where id=${row!.id}`;
    const response = await pending;
    expect(response.ok(), await response.text()).toBeTruthy();
    const body = await response.json();
    expect(body.provider).toBe("dot-antigravity");
    expect(body.answers).toEqual([
      { id: "ok", answer: "JS" },
      { id: "over", answer: "", warning: expect.stringContaining("exceeded 8") },
      { id: "invalid", answer: "", warning: expect.stringContaining("No exact option") },
      { id: "claim", answer: "", warning: expect.stringContaining("kubernetes") },
    ]);
    expect(await sql`select id from dot_answer_queue where id=${row!.id}`).toHaveLength(0);
    const dup = await request.post("/api/autofill/answers", { headers, data: { questions: [q[0], q[0]] } });
    expect(dup.status()).toBe(400);
  } finally {
    await pending.catch(() => undefined);
    await page.request.put("/api/settings", { data: { ai: { provider: "gemini", model: "gemini-3-flash-preview", reasoning: "low" } } });
    await sql.end();
  }
});

test("live dot worker answers through the extension API and falls back when stopped", async ({ page, request }) => {
  test.skip(process.env.DOT_LIVE_TEST !== "1", "opt-in checks using live Antigravity and Gemini");
  test.setTimeout(90_000);
  const schema = process.env.E2E_DB_SCHEMA;
  if (process.env.BASE_URL || !schema || !/^test[a-z0-9_]*$/.test(schema)) throw new Error("Explicit Playwright test schema required");
  const { spawn } = await import("node:child_process");
  await login(page);
  const setup = await page.request.put("/api/settings", { data: { ai: { provider: "dot-antigravity", model: "default", reasoning: "low" } } });
  expect(setup.ok()).toBeTruthy();
  const token = (await (await page.request.post("/api/settings/token")).json()).token;
  const headers = { Authorization: `Bearer ${token}` };
  const worker = spawn(process.execPath, ["worker/dot_answers.mjs"], {
    env: { ...process.env, DOT_QUEUE_SCHEMA: schema, DOT_QUEUE_DATABASE_URL: process.env.DATABASE_URL },
    stdio: ["ignore", "ignore", "inherit"],
  });
  async function stop() {
    if (worker.exitCode === null && worker.signalCode === null) {
      const done = new Promise<void>((resolve) => worker.once("exit", () => resolve()));
      worker.kill("SIGTERM");
      await done;
    }
  }
  try {
    const ask = () => request.post("/api/autofill/answers", {
      headers,
      data: { questions: [{ id: "q", question: "In at most 180 characters, why are you interested in this software engineering role?", max_length: 200 }] },
      timeout: 55_000,
    });
    const resp = await ask();
    expect(resp.ok(), await resp.text()).toBeTruthy();
    const actual = await resp.json();
    expect(actual.provider).toBe("dot-antigravity");
    expect(actual.answers[0].answer.length).toBeGreaterThan(20);
    expect(actual.answers[0].answer.length).toBeLessThanOrEqual(180);
    await stop();
    const retry = await ask();
    expect(retry.ok(), await retry.text()).toBeTruthy();
    const fallback = await retry.json();
    expect(fallback.provider).toBe("gemini");
    expect(fallback.fallback).toMatch(/Gemini was used/);
    expect(fallback.answers[0].answer.length).toBeGreaterThan(20);
    expect(fallback.answers[0].answer.length).toBeLessThanOrEqual(180);
  } finally {
    await stop();
    await page.request.put("/api/settings", { data: { ai: { provider: "gemini", model: "gemini-3-flash-preview", reasoning: "low" } } });
  }
});
