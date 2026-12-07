import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { sql } from "./db";
import { encrypt, decrypt } from "./crypto-box";
import type { Reasoning } from "./settings";

export async function completeOnDot(system: string, task: string, reasoning: Reasoning): Promise<string> {
  if (!process.env.DOT_QUEUE_SECRET) throw new Error("dot computer isn’t configured");
  const id = randomUUID();
  const deadline = Date.now() + 24_000;
  const payload = encrypt(JSON.stringify({ id, system, task, reasoning }), "dot-queue");
  try {
    await sql`insert into dot_answer_queue(id, payload, expires_at) values (${id}, ${payload}, now() + interval '24 seconds')`;
    // Fall back quickly if no worker claims this batch. Once claimed, allow time for inference.
    const pickupDeadline = Date.now() + 4_000;
    while (Date.now() < deadline) {
      const [row] = await sql`select state, result from dot_answer_queue where id=${id}`;
      if (row?.state === "done") {
        const result = JSON.parse(decrypt(row.result, "dot-queue"));
        if (result.id !== id || typeof result.text !== "string") throw new Error("Invalid worker response");
        return result.text;
      }
      if (!row || row.state === "failed" || (row.state === "pending" && Date.now() >= pickupDeadline)) break;
      await sleep(450);
    }
    throw new Error("dot computer did not answer in time");
  } finally {
    await sql`delete from dot_answer_queue where id=${id}`.catch(() => undefined);
  }
}
