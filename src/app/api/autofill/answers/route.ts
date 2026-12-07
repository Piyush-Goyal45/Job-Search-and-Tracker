import { NextResponse } from "next/server";
import { z } from "zod";
import { generateAnswers } from "@/lib/answers";
import { autofillAuth } from "@/lib/autofill-auth";
export const maxDuration = 60;
const S = z.object({
  manual: z.boolean().optional(),
  job_id: z.string().uuid().nullable().optional(), page_url: z.string().url().max(2000).nullable().optional(),
  questions: z.array(z.object({ id: z.string().min(1).max(80), question: z.string().trim().min(2).max(2000), max_length: z.number().int().nonnegative().max(20000).nullable().optional(), options: z.array(z.string().max(300)).max(60).nullable().optional() })).min(1).max(25),
});
export async function POST(req: Request) {
  const denied = await autofillAuth(req); if (denied) return denied;
  const p = S.safeParse(await req.json().catch(() => ({})));
  if (!p.success || new Set(p.data.questions.map((q) => q.id)).size !== p.data.questions.length) return NextResponse.json({ error: "Invalid questions" }, { status: 400 });
  try { return NextResponse.json(await generateAnswers(p.data.job_id ?? null, p.data.questions, p.data.page_url, { retrySingle: p.data.manual === true && p.data.questions.length === 1 })); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn’t write answers" }, { status: 502 }); }
}
